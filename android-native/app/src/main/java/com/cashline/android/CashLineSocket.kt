package com.cashline.android

import android.content.Context
import io.socket.client.IO
import io.socket.client.Socket
import org.json.JSONObject

class CashLineSocket(
    context: Context,
    private val onMessage: (JSONObject) -> Unit,
    private val onStatus: (JSONObject) -> Unit
) {
    private val socket: Socket?

    init {
        val raw = context.getSharedPreferences("cashline_session", Context.MODE_PRIVATE)
            .getString("cookie", null)
        val session = try { JSONObject(raw ?: "").optString("value") } catch (_: Exception) { "" }
        socket = if (session.isBlank()) null else try {
            val options = IO.Options().apply {
                reconnection = true
                reconnectionAttempts = Int.MAX_VALUE
                reconnectionDelay = 1000
                timeout = 20000
                extraHeaders = mapOf("Cookie" to listOf("dedsec_session=$session"))
            }
            IO.socket(BuildConfig.API_BASE_URL, options)
        } catch (_: Exception) { null }

        socket?.on("new_message") { args ->
            (args.firstOrNull() as? JSONObject)?.let(onMessage)
        }
        socket?.on("user_status_change") { args ->
            (args.firstOrNull() as? JSONObject)?.let(onStatus)
        }
    }

    fun connect() { socket?.connect() }
    fun close() { socket?.off(); socket?.disconnect(); socket?.close() }
}
