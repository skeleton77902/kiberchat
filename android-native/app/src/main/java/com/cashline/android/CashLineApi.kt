package com.cashline.android

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.HttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

data class User(val id: Int, val username: String, val dedsecId: String, val bio: String = "", val status: String = "offline")
data class Contact(val id: Int, val username: String, val status: String, val unread: Int)
data class ChatMessage(val id: Int, val senderId: Int, val text: String, val time: String)

class CashLineApi(context: Context) {
    private val prefs = context.getSharedPreferences("cashline_session", Context.MODE_PRIVATE)
    private val client = OkHttpClient.Builder().cookieJar(SessionCookieJar(prefs))
        .connectTimeout(25, TimeUnit.SECONDS).readTimeout(35, TimeUnit.SECONDS).build()
    private val jsonType = "application/json; charset=utf-8".toMediaType()
    private val base = BuildConfig.API_BASE_URL.trimEnd('/')

    private fun request(path: String, method: String = "GET", body: JSONObject? = null): JSONObject {
        val builder = Request.Builder().url(base + path).header("Accept", "application/json")
        when (method) {
            "POST" -> builder.post((body ?: JSONObject()).toString().toRequestBody(jsonType))
            "DELETE" -> builder.delete()
            else -> builder.get()
        }
        client.newCall(builder.build()).execute().use { response ->
            val text = response.body?.string().orEmpty()
            val data = try { JSONObject(text) } catch (_: Exception) { JSONObject() }
            if (!response.isSuccessful) throw IllegalStateException(data.optString("error").ifBlank { "Ошибка сервера: ${response.code}" })
            return data
        }
    }

    private fun requestArray(path: String): JSONArray {
        val req = Request.Builder().url(base + path).header("Accept", "application/json").build()
        client.newCall(req).execute().use { response ->
            val text = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                val error = try { JSONObject(text).optString("error") } catch (_: Exception) { "" }
                throw IllegalStateException(error.ifBlank { "Ошибка сервера: ${response.code}" })
            }
            return JSONArray(text)
        }
    }

    private fun user(o: JSONObject) = User(o.optInt("userId"), o.optString("username"), o.optString("dedsecId"), o.optString("bio"), o.optString("status"))

    suspend fun me(): User = withContext(Dispatchers.IO) { user(request("/api/me")) }

    suspend fun login(username: String, password: String): User = withContext(Dispatchers.IO) {
        val o = request("/api/login", "POST", JSONObject().put("username", username).put("password", password))
        if (o.optBoolean("requires2FA")) throw TwoFactorRequired()
        user(o)
    }

    suspend fun login2fa(username: String, code: String): User = withContext(Dispatchers.IO) {
        user(request("/api/login/2fa", "POST", JSONObject().put("username", username).put("code", code)))
    }

    suspend fun register(username: String, password: String): User = withContext(Dispatchers.IO) {
        user(request("/api/register", "POST", JSONObject().put("username", username).put("password", password)))
    }

    suspend fun logout() = withContext(Dispatchers.IO) { request("/api/logout", "POST"); Unit }

    suspend fun contacts(): List<Contact> = withContext(Dispatchers.IO) {
        val arr = requestArray("/api/contacts")
        (0 until arr.length()).map { i ->
            val o = arr.getJSONObject(i)
            Contact(o.optInt("id"), o.optString("username"), o.optString("status"), o.optInt("unread"))
        }
    }

    suspend fun messages(contactId: Int): List<ChatMessage> = withContext(Dispatchers.IO) {
        val arr = requestArray("/api/messages/$contactId")
        (0 until arr.length()).map { i ->
            val o = arr.getJSONObject(i)
            ChatMessage(o.optInt("id"), o.optInt("sender_id"), o.optString("message"), o.optString("created_at"))
        }
    }

    suspend fun sendMessage(contactId: Int, text: String): ChatMessage = withContext(Dispatchers.IO) {
        val o = request("/api/messages", "POST", JSONObject().put("receiverId", contactId).put("message", text))
        ChatMessage(o.optInt("id"), o.optInt("sender_id"), o.optString("message"), o.optString("created_at"))
    }

    suspend fun addContact(username: String) = withContext(Dispatchers.IO) {
        request("/api/contacts/add", "POST", JSONObject().put("contactUsername", username)); Unit
    }

    suspend fun support(message: String): String = withContext(Dispatchers.IO) {
        val body = JSONObject().put("messages", JSONArray().put(JSONObject().put("role", "user").put("content", message)))
        request("/api/support/chat", "POST", body).optString("answer")
    }
}

class TwoFactorRequired : Exception("Требуется код двухфакторной защиты")

private class SessionCookieJar(private val prefs: android.content.SharedPreferences) : CookieJar {
    private var cookies: List<Cookie> = run {
        val raw = prefs.getString("cookie", null)
        if (raw.isNullOrBlank()) emptyList() else try {
            val obj = JSONObject(raw)
            listOf(Cookie.Builder().name(obj.getString("name")).value(obj.getString("value"))
                .domain(obj.getString("domain")).path("/")
                .expiresAt(obj.optLong("expires", System.currentTimeMillis() + 30L * 24 * 3600 * 1000)).build())
        } catch (_: Exception) { emptyList() }
    }

    @Synchronized override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
        val session = cookies.firstOrNull { it.name == "dedsec_session" } ?: return
        if (session.expiresAt <= System.currentTimeMillis() || session.value.isBlank()) {
            this.cookies = emptyList()
            prefs.edit().remove("cookie").apply()
            return
        }
        this.cookies = listOf(session)
        prefs.edit().putString("cookie", JSONObject()
            .put("name", session.name).put("value", session.value)
            .put("domain", session.domain).put("expires", session.expiresAt).toString()).apply()
    }

    @Synchronized override fun loadForRequest(url: HttpUrl): List<Cookie> = cookies.filter { it.expiresAt > System.currentTimeMillis() && it.matches(url) }
}
