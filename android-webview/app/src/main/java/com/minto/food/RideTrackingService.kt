package com.minto.food

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.location.Location
import android.os.Build
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.util.Log
import android.webkit.CookieManager
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.google.android.gms.location.FusedLocationProviderClient
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.ArrayDeque
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * YLP TAXI ride tracker (riders only).
 *
 * Runs as a location foreground service while a rider has an active ride, so GPS keeps counting the
 * km with the screen off or another app open (WhatsApp, a call, Maps). It never runs for customers.
 *
 *  - Started by the rider page (MainActivity's MintoRider bridge) when a ride becomes active, while the
 *    app is on screen, and stopped when the ride ends, the rider logs out, or the server reports no ride.
 *  - Readings come from the fused provider at high accuracy (GPS) every ~3 s. Mock (fake GPS) readings
 *    are dropped so the fare cannot be inflated. The server applies its own accuracy, drift and jump filters.
 *  - Each reading is queued and sent in order to <TAXI_URL>/api/driver/location with the rider's login
 *    cookie and its age. When the network drops, readings wait in the queue and are sent when it returns,
 *    so no km are lost; the age lets the server time them correctly whatever the phone's clock says.
 */
class RideTrackingService : Service() {

    companion object {
        private const val TAG = "RideTracking"
        private const val CHANNEL_ID = "ride_tracking"
        private const val NOTIFICATION_ID = 4711
        private const val ACTION_START = "com.minto.food.ride.START"
        private const val ACTION_STOP = "com.minto.food.ride.STOP"
        private const val EXTRA_RIDE = "ride_id"
        private const val INTERVAL_MS = 3_000L
        private const val MAX_QUEUE = 20_000          // ~16 h of readings at 3 s
        private const val NO_RIDE_LIMIT = 3           // server said "no active ride" this many times in a row: stop

        @Volatile var running: Boolean = false
            private set

        fun taxiBase(): String = BuildConfig.TAXI_URL.trimEnd('/')

        fun start(context: Context, rideId: String) {
            if (taxiBase().isEmpty()) return
            val i = Intent(context, RideTrackingService::class.java).setAction(ACTION_START).putExtra(EXTRA_RIDE, rideId)
            ContextCompat.startForegroundService(context, i)
        }

        fun stop(context: Context) {
            if (!running) return
            context.startService(Intent(context, RideTrackingService::class.java).setAction(ACTION_STOP))
        }
    }

    private data class Reading(val lat: Double, val lng: Double, val accuracy: Float, val elapsedNanos: Long)

    private lateinit var fused: FusedLocationProviderClient
    private val queue = ArrayDeque<Reading>()
    private val sender = Executors.newSingleThreadScheduledExecutor()
    private var sending = false
    private var failures = 0
    private var noRide = 0
    private var rideId: String? = null
    private var wakeLock: PowerManager.WakeLock? = null

    private val callback = object : LocationCallback() {
        override fun onLocationResult(result: LocationResult) {
            for (loc in result.locations) accept(loc)
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        fused = LocationServices.getFusedLocationProviderClient(this)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> { shutdown(); return START_NOT_STICKY }
            ACTION_START -> {
                // startForeground must be called promptly after startForegroundService, before anything else.
                if (!goForeground()) { stopSelf(); return START_NOT_STICKY }
                val id = intent.getStringExtra(EXTRA_RIDE)
                if (id != null && id != rideId) { rideId = id; noRide = 0 }
                if (!running) beginUpdates()
            }
            // Restarted by the system after being killed (START_REDELIVER_INTENT normally redelivers ACTION_START).
            else -> if (!running) { if (!goForeground()) { stopSelf(); return START_NOT_STICKY }; beginUpdates() }
        }
        return START_REDELIVER_INTENT
    }

    private fun hasFineLocation() =
        ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED

    private fun goForeground(): Boolean {
        if (!hasFineLocation()) return false
        createChannel()
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(NOTIFICATION_ID, buildNotification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
            } else {
                startForeground(NOTIFICATION_ID, buildNotification())
            }
            true
        } catch (e: Exception) {
            // Android 12+ refuses to start it from the background, or permission was withdrawn.
            Log.w(TAG, "could not start foreground: ${e.message}")
            false
        }
    }

    @Suppress("MissingPermission") // checked in goForeground
    private fun beginUpdates() {
        val request = LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, INTERVAL_MS)
            .setMinUpdateIntervalMillis(1_000L)
            .setMinUpdateDistanceMeters(0f)       // the server decides what is movement; don't hide slow riding
            .setWaitForAccurateLocation(true)
            .setMaxUpdateDelayMillis(0L)          // no batching: the customer sees the rider live
            .build()
        try {
            fused.requestLocationUpdates(request, callback, Looper.getMainLooper())
            running = true
            // Keeps the CPU awake so queued readings are sent while the screen is off. Capped at 12 h.
            wakeLock = (getSystemService(Context.POWER_SERVICE) as PowerManager)
                .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "minto:ride-tracking").apply {
                    setReferenceCounted(false)
                    acquire(TimeUnit.HOURS.toMillis(12))
                }
        } catch (e: SecurityException) {
            Log.w(TAG, "location permission missing", e)
            shutdown()
        }
    }

    private fun accept(loc: Location) {
        val mock = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) loc.isMock else @Suppress("DEPRECATION") loc.isFromMockProvider
        if (mock) return
        val r = Reading(loc.latitude, loc.longitude, if (loc.hasAccuracy()) loc.accuracy else 9999f, loc.elapsedRealtimeNanos)
        sender.execute {
            if (queue.size >= MAX_QUEUE) queue.pollFirst()
            queue.addLast(r)
            if (!sending) drain()
        }
    }

    /** Runs on the sender thread: sends queued readings oldest first until empty or the network fails. */
    private fun drain() {
        sending = true
        while (true) {
            val r = queue.peekFirst() ?: break
            when (post(r)) {
                Result.SENT -> { queue.pollFirst(); failures = 0 }
                Result.DROP -> queue.pollFirst()
                Result.RETRY -> {
                    failures++
                    val wait = minOf(30_000L, 1_000L shl minOf(failures, 5))
                    sender.schedule({ drain() }, wait, TimeUnit.MILLISECONDS)
                    return // keep sending = true until the scheduled drain runs
                }
                Result.STOP -> { queue.clear(); sending = false; android.os.Handler(Looper.getMainLooper()).post { shutdown() }; return }
            }
        }
        sending = false
    }

    private enum class Result { SENT, DROP, RETRY, STOP }

    private fun post(r: Reading): Result {
        val base = taxiBase()
        if (base.isEmpty()) return Result.STOP
        val ageMs = (SystemClock.elapsedRealtimeNanos() - r.elapsedNanos) / 1_000_000
        if (ageMs > TimeUnit.HOURS.toMillis(6)) return Result.DROP
        val body = JSONObject()
            .put("lat", r.lat).put("lng", r.lng)
            .put("accuracy", Math.round(r.accuracy.toDouble()).coerceAtMost(100_000))
            .put("age", ageMs.coerceAtLeast(0))
            .toString()
        var conn: HttpURLConnection? = null
        return try {
            val cookie = CookieManager.getInstance().getCookie(base)
            conn = (URL("$base/api/driver/location").openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 10_000
                readTimeout = 15_000
                doOutput = true
                setRequestProperty("Content-Type", "application/json")
                if (!cookie.isNullOrEmpty()) setRequestProperty("Cookie", cookie)
            }
            conn.outputStream.use { it.write(body.toByteArray()) }
            val code = conn.responseCode
            when {
                code in 200..299 -> {
                    val text = conn.inputStream.bufferedReader().use { it.readText() }
                    val active = runCatching { JSONObject(text).has("booking_id") }.getOrDefault(true)
                    noRide = if (active) 0 else noRide + 1
                    if (noRide >= NO_RIDE_LIMIT && queue.size <= 1) Result.STOP else Result.SENT
                }
                code == 401 || code == 403 -> Result.STOP      // logged out or not a rider
                code == 400 -> Result.DROP                     // a reading the server can't use
                else -> Result.RETRY                           // 429 / 5xx: try again shortly
            }
        } catch (e: Exception) {
            Result.RETRY                                       // no network: keep it for later
        } finally {
            conn?.disconnect()
        }
    }

    private fun shutdown() {
        if (running) runCatching { fused.removeLocationUpdates(callback) }
        running = false
        wakeLock?.let { if (it.isHeld) it.release() }
        wakeLock = null
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) stopForeground(STOP_FOREGROUND_REMOVE)
        else @Suppress("DEPRECATION") stopForeground(true)
        stopSelf()
    }

    override fun onDestroy() {
        if (running) runCatching { fused.removeLocationUpdates(callback) }
        running = false
        wakeLock?.let { if (it.isHeld) it.release() }
        sender.shutdownNow()
        super.onDestroy()
    }

    private fun createChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val nm = getSystemService(NotificationManager::class.java)
        if (nm.getNotificationChannel(CHANNEL_ID) != null) return
        nm.createNotificationChannel(
            NotificationChannel(CHANNEL_ID, "Ride tracking (riders)", NotificationManager.IMPORTANCE_LOW).apply {
                description = "Shown while YLP TAXI measures an active ride"
                setShowBadge(false)
            }
        )
    }

    private fun buildNotification(): Notification {
        val open = Intent(this, MainActivity::class.java)
            .setAction(Intent.ACTION_VIEW)
            .putExtra(MainActivity.EXTRA_TAXI_PATH, "/driver")
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        val pi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("YLP TAXI ride in progress")
            .setContentText("Your location is used to measure this ride's km and show the customer where you are.")
            .setStyle(NotificationCompat.BigTextStyle().bigText("Your location is used to measure this ride's km and show the customer where you are. It stops when the ride ends."))
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_NAVIGATION)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setContentIntent(pi)
            .build()
    }
}
