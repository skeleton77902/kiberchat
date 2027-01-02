package com.cashline.android

import android.content.Context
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

class CashLineApi(context: Context) {
    private val prefs = context.getSharedPreferences("cashline_session", Context.MODE_PRIVATE)
    private val cookieJar = SessionCookieJar(prefs)
    private val client = OkHttpClient.Builder()
        .cookieJar(cookieJar)
        .connectTimeout(25, TimeUnit.SECONDS)
        .readTimeout(35, TimeUnit.SECONDS)
        .build()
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

    fun me(): User {
        val o = request("/api/me")
        return User(o.optInt("userId"), o.optString("username"), o.optString("dedsecId"), o.optString("bio"), o.optString("status"))
    }

    fun login(username: String, password: String): User {
        val o = request("/api/login", "POST", JSONObject().put("username", username).put("password", password))
        if (o.optBoolean("requires2FA")) throw IllegalStateException("Для этого аккаунта требуется 2FA. Подключение подтверждения будет добавлено следующим этапом.")
        return User(o.optInt("userId"), o.optString("username"), o.optString("dedsecId"))
    }

    fun register(username: String, password: String): User {
        val o = request("/api/register", "POST", JSONObject().put("username", username).put("password", password))
        return User(o.optInt("userId"), o.optString("username"), o.optString("dedsecId"))
    }

    fun logout() { request("/api/logout", "POST") }

    fun contacts(): List<Contact> {
        val arr = requestArray("/api/contacts")
        return (0 until arr.length()).map { i ->
            val o = arr.getJSONObject(i)
            Contact(o.optInt("id"), o.optString("username"), o.optString("status"), o.optInt("unread"))
        }
    }

    fun messages(contactId: Int): List<ChatMessage> {
        val arr = requestArray("/api/messages/$contactId")
        return (0 until arr.length()).map { i ->
            val o = arr.getJSONObject(i)
            ChatMessage(o.optInt("id"), o.optInt("sender_id"), o.optString("message"), o.optString("created_at"))
        }
    }

    fun sendMessage(contactId: Int, text: String): ChatMessage {
        val o = request("/api/messages/$contactId", "POST", JSONObject().put("receiverId", contactId).put("message", text))
        return ChatMessage(o.optInt("id"), o.optInt("sender_id"), o.optString("message"), o.optString("created_at"))
    }

    fun addContact(username: String) {
        request("/api/contacts/add", "POST", JSONObject().put("contactUsername", username))
    }

    fun support(message: String): String {
        val body = JSONObject().put("messages", JSONArray().put(JSONObject().put("role", "user").put("content", message)))
        return request("/api/support/chat", "POST", body).optString("answer")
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
}

private class SessionCookieJar(private val prefs: android.content.SharedPreferences) : CookieJar {
    private var cookies: List<Cookie> = run {
        val raw = prefs.getString("cookie", null)
        if (raw.isNullOrBlank()) emptyList() else try {
            val obj = JSONObject(raw)
            listOf(Cookie.Builder().name(obj.getString("name")).value(obj.getString("value"))
                .domain(obj.getString("domain")).path("/").expiresAt(obj.optLong("expires", System.currentTimeMillis() + 30L * 24 * 3600 * 1000)).build())
        } catch (_: Exception) { emptyList() }
    }

    @Synchronized override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
        val session = cookies.firstOrNull { it.name == "dedsec_session" } ?: return
        this.cookies = listOf(session)
        prefs.edit().putString("cookie", JSONObject()
            .put("name", session.name).put("value", session.value)
            .put("domain", session.domain).put("expires", session.expiresAt).toString()).apply()
    }

    @Synchronized override fun loadForRequest(url: HttpUrl): List<Cookie> = cookies.filter { it.matches(url) }
}
