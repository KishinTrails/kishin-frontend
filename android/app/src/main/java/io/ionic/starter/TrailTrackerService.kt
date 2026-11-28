package io.kishintrails.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.os.IBinder
import android.os.Looper
import android.util.Log
import androidx.annotation.RequiresApi
import androidx.core.app.NotificationCompat
import com.getcapacitor.JSObject
import com.google.android.gms.location.FusedLocationProviderClient
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import com.google.common.geometry.S2CellId
import com.google.common.geometry.S2LatLng
import okhttp3.Call
import okhttp3.Callback
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.Response
import okhttp3.MediaType.Companion.toMediaType
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException

class TrailTrackerService : Service() {

    private lateinit var fusedClient: FusedLocationProviderClient
    private lateinit var locationCallback: LocationCallback
    private lateinit var okHttp: OkHttpClient

    private lateinit var prefs: SharedPreferences

    private var token = ""
    private var apiBase = ""
    private var lastJsNotifyMs = 0L
    private var lastApiCallMs = 0L

    /** The level-16 cell of the last fix, so a cell is queued once on entering it. */
    private var lastCell = ""

    /**
     * Cells entered and not yet accepted by the API, oldest first. Saved in [prefs] on each
     * change, so a cell survives a failed request, a restart of the service or of the phone.
     * Read and written from the main thread (location) and OkHttp's threads (responses):
     * every access holds the lock of this list.
     */
    private val pending = LinkedHashSet<String>()

    /** True while a POST is in flight, so a slow request is never sent twice. */
    private var sending = false

    private val jsIntervalMs  =  2_000L   // how often the Vue layer receives a position update
    private val apiIntervalMs = 20_000L   // at most one POST per interval, only when cells are pending

    // -------------------------------------------------------------------------
    // Lifecycle
    // -------------------------------------------------------------------------

    override fun onCreate() {
        super.onCreate()
        fusedClient = LocationServices.getFusedLocationProviderClient(this)
        okHttp = OkHttpClient()
        prefs = getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        synchronized(pending) {
            pending.addAll(prefs.getString(KEY_PENDING, "")!!.split(',').filter { it.isNotEmpty() })
        }

        locationCallback = object : LocationCallback() {
            @RequiresApi(26)
            override fun onLocationResult(result: LocationResult) {
                val location = result.lastLocation ?: return
                val now = System.currentTimeMillis()

                if (now - lastJsNotifyMs >= jsIntervalMs) {
                    lastJsNotifyMs = now
                    TrailTrackerPlugin.instance?.sendPosition(
                        JSObject().apply {
                            put("latitude", location.latitude)
                            put("longitude", location.longitude)
                            put("accuracy", location.accuracy)
                            put("timestamp", now)
                        }
                    )
                }

                // Every cell the position enters is queued, whatever the interval: the map
                // draws each one, so the server must receive each one.
                val cell = latLngToS2Token(location.latitude, location.longitude, 16)
                if (cell != lastCell) {
                    lastCell = cell
                    queueCell(cell)
                }

                if (now - lastApiCallMs >= apiIntervalMs) {
                    lastApiCallMs = now
                    sendPending()
                }
            }
        }
    }

    @RequiresApi(26)
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.hasExtra("apiBase") == true) {
            // Started by the plugin: these are the current token and address.
            token   = intent.getStringExtra("token")   ?: ""
            apiBase = intent.getStringExtra("apiBase") ?: ""
            prefs.edit().putString(KEY_TOKEN, token).putString(KEY_API_BASE, apiBase).apply()
        } else {
            // Restarted by Android after it killed the service (START_STICKY): the intent is
            // null, so the values saved by the last start are used.
            token   = prefs.getString(KEY_TOKEN, "")    ?: ""
            apiBase = prefs.getString(KEY_API_BASE, "") ?: ""
        }

        startForeground(NOTIFICATION_ID, buildNotification())
        if (apiBase.isEmpty()) {
            Log.e(TAG, "No API address: started without one and none saved")
            stopSelf()
            return START_NOT_STICKY
        }
        startLocationUpdates()

        return START_STICKY
    }

    override fun onDestroy() {
        fusedClient.removeLocationUpdates(locationCallback)
        // One last attempt for the cells entered since the last POST; those it does not
        // deliver stay saved and go with the next start.
        sendPending()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?) = null

    // -------------------------------------------------------------------------
    // Location
    // -------------------------------------------------------------------------

    private fun startLocationUpdates() {
        val request = LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 2_000L)
            .setMinUpdateIntervalMillis(2_000L)
            .build()

        try {
            fusedClient.requestLocationUpdates(request, locationCallback, Looper.getMainLooper())
        } catch (e: SecurityException) {
            Log.e(TAG, "Location permission missing — service cannot track", e)
            stopSelf()
        }
    }

    private fun latLngToS2Token(lat: Double, lng: Double, level: Int): String {
        val latLng = S2LatLng.fromDegrees(lat, lng)
        return S2CellId.fromLatLng(latLng).parent(level).toToken()
    }

    // -------------------------------------------------------------------------
    // API reporting
    // -------------------------------------------------------------------------

    /** Adds a cell to the queue and saves the queue. */
    private fun queueCell(cell: String) {
        synchronized(pending) {
            if (pending.add(cell)) savePending()
        }
    }

    /** Writes the queue to [prefs]; called with the lock of [pending] held. */
    private fun savePending() {
        prefs.edit().putString(KEY_PENDING, pending.joinToString(",")).apply()
    }

    /**
     * POSTs the queued cells, at most [MAX_CELLS_PER_POST], in one request. Nothing is sent
     * while the queue is empty or a request is in flight.
     *
     * The cells sent leave the queue once the API answers 2xx, also those it skipped (its
     * answer is final for them), and after another 4xx, which a resend would only repeat.
     * After a 401 (expired token: the next start brings a new one), a 5xx or a network
     * error they stay queued for the next interval. Runs on OkHttp's thread pool.
     */
    private fun sendPending() {
        val cells: List<String>
        synchronized(pending) {
            if (sending || pending.isEmpty() || apiBase.isEmpty()) return
            cells = pending.take(MAX_CELLS_PER_POST)
            sending = true
        }

        val json = JSONObject().put("cells", JSONArray(cells)).toString()
        val request = try {
            Request.Builder()
                .url("$apiBase/trails/explored")
                .post(RequestBody.create("application/json".toMediaType(), json))
                .apply { if (token.isNotEmpty()) header("Authorization", "Bearer $token") }
                .build()
        } catch (e: IllegalArgumentException) {
            Log.e(TAG, "Invalid API address: ${e.message}")
            synchronized(pending) { sending = false }
            return
        }

        okHttp.newCall(request).enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) {
                Log.w(TAG, "Sending ${cells.size} cells failed, kept for the next attempt: ${e.message}")
                synchronized(pending) { sending = false }
            }

            override fun onResponse(call: Call, response: Response) {
                val code = response.code
                val body = response.body?.string().orEmpty()
                response.close()
                val done = code in 200..299 || (code in 400..499 && code != 401)
                synchronized(pending) {
                    if (done) {
                        pending.removeAll(cells.toSet())
                        savePending()
                    }
                    sending = false
                }
                when {
                    code in 200..299 -> Log.d(TAG, "Sent ${cells.size} cells → HTTP $code ${skippedSummary(body)}")
                    done -> Log.e(TAG, "Sent ${cells.size} cells → HTTP $code, dropped: $body")
                    else -> Log.w(TAG, "Sent ${cells.size} cells → HTTP $code, kept for the next attempt")
                }
            }
        })
    }

    /** The added and skipped counts of a 2xx answer, for the log. */
    private fun skippedSummary(body: String): String = try {
        val answer = JSONObject(body)
        "added ${answer.optJSONArray("added")?.length() ?: 0}, skipped ${answer.optJSONArray("skipped")?.length() ?: 0}"
    } catch (e: org.json.JSONException) {
        ""
    }

    // -------------------------------------------------------------------------
    // Notification
    // -------------------------------------------------------------------------

    @RequiresApi(26)
    private fun buildNotification(): Notification {
        val manager = getSystemService(NotificationManager::class.java)
        if (manager.getNotificationChannel(CHANNEL_ID) == null) {
            manager.createNotificationChannel(
                NotificationChannel(
                    CHANNEL_ID,
                    "Trail Tracking",
                    NotificationManager.IMPORTANCE_LOW
                )
            )
        }
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("Trail Tracking Active")
            .setContentText("Kishin Trails is recording your trail.")
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setOngoing(true)
            .build()
    }

    // -------------------------------------------------------------------------
    // Constants
    // -------------------------------------------------------------------------

    companion object {
        private const val TAG             = "TrailTrackerService"
        private const val CHANNEL_ID      = "trail_tracker"
        private const val NOTIFICATION_ID = 1

        /** The API reads at most 100 cells of one request (trails.py). */
        private const val MAX_CELLS_PER_POST = 100

        /** App-private storage of the token, the API address and the queue. */
        const val PREFS        = "trail_tracker"
        const val KEY_TOKEN    = "token"
        private const val KEY_API_BASE = "apiBase"
        private const val KEY_PENDING  = "pending"
    }
}
