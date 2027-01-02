package com.cashline.android

import android.os.Bundle
import android.content.Context
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Chat
import androidx.compose.material.icons.filled.Contacts
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Send
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.launch

private val Ink = Color(0xFF07100D)
private val Panel = Color(0xFF101B16)
private val Panel2 = Color(0xFF17251E)
private val Emerald = Color(0xFF00D68F)
private val Muted = Color(0xFF91A49A)
private val Gold = Color(0xFFFFC857)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val api = CashLineApi(applicationContext)
        setContent { CashLineApp(api, applicationContext) }
    }
}

private data class User(val id: Int, val username: String, val dedsecId: String, val bio: String = "", val status: String = "offline")
private data class Contact(val id: Int, val username: String, val status: String, val unread: Int)
private data class ChatMessage(val id: Int, val senderId: Int, val text: String, val time: String)

@Composable
private fun CashLineApp(api: CashLineApi, appContext: Context) {
    val scope = rememberCoroutineScope()
    var me by remember { mutableStateOf<User?>(null) }
    var contacts by remember { mutableStateOf(emptyList<Contact>()) }
    var selected by remember { mutableStateOf<Contact?>(null) }
    var messages by remember { mutableStateOf(emptyList<ChatMessage>()) }
    var screen by remember { mutableStateOf("chats") }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var draft by remember { mutableStateOf("") }
    var supportReply by remember { mutableStateOf("") }
    var supportInput by remember { mutableStateOf("") }

    suspend fun refreshContacts() { contacts = api.contacts() }
    suspend fun openChat(contact: Contact) {
        selected = contact
        messages = api.messages(contact.id)
        screen = "chat"
    }

    LaunchedEffect(Unit) {
        loading = true
        try { me = api.me(); refreshContacts() } catch (_: Exception) { /* Login screen is shown when no session exists. */ }
        loading = false
    }

    DisposableEffect(me?.id) {
        if (me == null) {
            onDispose { }
        } else {
            val live = CashLineSocket(
                appContext,
                onMessage = {
                    scope.launch {
                        try {
                            refreshContacts()
                            selected?.let { messages = api.messages(it.id) }
                        } catch (_: Exception) { }
                    }
                },
                onStatus = {
                    scope.launch { try { refreshContacts() } catch (_: Exception) { } }
                }
            )
            live.connect()
            onDispose { live.close() }
        }
    }

    MaterialTheme(colorScheme = darkColorScheme(
        primary = Emerald, onPrimary = Ink, background = Ink, surface = Panel,
        onBackground = Color.White, onSurface = Color.White, secondary = Gold
    )) {
        Surface(Modifier.fillMaxSize(), color = Ink) {
            when {
                loading && me == null -> Box(Modifier.fillMaxSize(), Alignment.Center) { CircularProgressIndicator(color = Emerald) }
                me == null -> LoginScreen(api, onLogin = { user -> me = user; scope.launch { refreshContacts() } }, onError = { error = it }, error = error)
                screen == "chat" && selected != null -> ChatScreen(
                    contact = selected!!, me = me!!, messages = messages, draft = draft,
                    onDraft = { draft = it }, onBack = { screen = "chats" },
                    onSend = {
                        val text = draft.trim()
                        if (text.isNotEmpty()) scope.launch {
                            try {
                                val sent = api.sendMessage(selected!!.id, text)
                                messages = (messages.filterNot { it.id == sent.id } + sent).sortedBy { it.id }
                                draft = ""
                            } catch (e: Exception) { error = e.message ?: "Не удалось отправить сообщение" }
                        }
                    }
                )
                screen == "profile" -> ProfileScreen(me!!, onBack = { screen = "chats" }, onLogout = {
                    scope.launch { api.logout(); me = null; selected = null; screen = "chats" }
                })
                screen == "support" -> SupportScreen(
                    input = supportInput, reply = supportReply,
                    onInput = { supportInput = it }, onBack = { screen = "chats" },
                    onSend = {
                        val question = supportInput.trim()
                        if (question.isNotEmpty()) scope.launch {
                            loading = true
                            try { supportReply = api.support(question); supportInput = "" }
                            catch (e: Exception) { supportReply = e.message ?: "AI Support временно недоступен" }
                            loading = false
                        }
                    }, loading = loading
                )
                else -> ChatsScreen(
                    user = me!!, contacts = contacts, onOpen = { contact -> scope.launch { openChat(contact) } },
                    onAdd = { username -> scope.launch {
                        try { api.addContact(username); refreshContacts(); error = "" }
                        catch (e: Exception) { error = e.message ?: "Не удалось добавить контакт" }
                    } },
                    onProfile = { screen = "profile" }, onSupport = { screen = "support" },
                    error = error, onRefresh = { scope.launch { refreshContacts() } }
                )
            }
        }
    }
}

@Composable
private fun BrandHeader() {
    Column(Modifier.padding(bottom = 22.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(42.dp).background(Emerald.copy(alpha = .14f), RoundedCornerShape(14.dp)), Alignment.Center) {
                Text("＄", color = Emerald, fontSize = 25.sp, fontWeight = FontWeight.Bold)
            }
            Spacer(Modifier.width(12.dp))
            Column {
                Text("Cash-Line", color = Color.White, fontSize = 23.sp, fontWeight = FontWeight.Bold)
                Text("Общайся. Зарабатывай.", color = Muted, fontSize = 12.sp)
            }
            Spacer(Modifier.weight(1f))
            Text("♛", color = Gold, fontSize = 25.sp)
        }
    }
}

@Composable
private fun LoginScreen(api: CashLineApi, onLogin: (User) -> Unit, onError: (String) -> Unit, error: String) {
    val scope = rememberCoroutineScope()
    var username by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var registering by remember { mutableStateOf(false) }
    var needs2fa by remember { mutableStateOf(false) }
    var twoFactorCode by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxSize().background(Ink).padding(horizontal = 24.dp), verticalArrangement = Arrangement.Center) {
        BrandHeader()
        Text(if (registering) "Создать аккаунт" else "С возвращением", color = Color.White, fontSize = 26.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(20.dp))
        OutlinedTextField(username, { username = it }, label = { Text("Никнейм") }, singleLine = true, modifier = Modifier.fillMaxWidth(), colors = fieldColors())
        Spacer(Modifier.height(12.dp))
        OutlinedTextField(password, { password = it }, label = { Text("Пароль") }, singleLine = true, visualTransformation = PasswordVisualTransformation(), modifier = Modifier.fillMaxWidth(), colors = fieldColors())
        if (needs2fa && !registering) {
            Spacer(Modifier.height(12.dp))
            OutlinedTextField(twoFactorCode, { twoFactorCode = it.filter(Char::isDigit).take(6) }, label = { Text("Код 2FA") }, singleLine = true, modifier = Modifier.fillMaxWidth(), colors = fieldColors())
        }
        if (error.isNotBlank()) Text(error, color = Color(0xFFFF7777), modifier = Modifier.padding(top = 10.dp))
        Spacer(Modifier.height(18.dp))
        Button(onClick = {
            scope.launch {
                busy = true
                try {
                    val signedIn = when {
                        registering -> api.register(username, password)
                        needs2fa -> api.login2fa(username, twoFactorCode)
                        else -> api.login(username, password)
                    }
                    onLogin(signedIn)
                } catch (_: TwoFactorRequired) {
                    needs2fa = true
                    onError("Введи шестизначный код из приложения-аутентификатора.")
                } catch (e: Exception) { onError(e.message ?: "Ошибка входа") }
                busy = false
            }
        }, enabled = !busy && username.isNotBlank() && (if (needs2fa && !registering) twoFactorCode.length == 6 else password.isNotBlank()), modifier = Modifier.fillMaxWidth().height(52.dp), colors = ButtonDefaults.buttonColors(containerColor = Emerald, contentColor = Ink)) {
            if (busy) CircularProgressIndicator(Modifier.size(20.dp), color = Ink) else Text(if (registering) "Зарегистрироваться" else if (needs2fa) "Подтвердить код" else "Войти", fontWeight = FontWeight.Bold)
        }
        TextButton(onClick = { registering = !registering; needs2fa = false; twoFactorCode = "" }, modifier = Modifier.align(Alignment.CenterHorizontally)) {
            Text(if (registering) "Уже есть аккаунт? Войти" else "Нет аккаунта? Регистрация", color = Emerald)
        }
    }
}

@Composable
private fun ChatsScreen(user: User, contacts: List<Contact>, onOpen: (Contact) -> Unit, onAdd: (String) -> Unit, onProfile: () -> Unit, onSupport: () -> Unit, error: String, onRefresh: () -> Unit) {
    var query by remember { mutableStateOf("") }
    var addName by remember { mutableStateOf("") }
    Column(Modifier.fillMaxSize().background(Ink).padding(top = 18.dp)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) { BrandHeader() }
            IconButton(onClick = onProfile) { Icon(Icons.Default.Person, null, tint = Emerald) }
        }
        OutlinedTextField(query, { query = it }, placeholder = { Text("Поиск чатов...") }, singleLine = true, modifier = Modifier.fillMaxWidth().padding(horizontal = 18.dp), colors = fieldColors())
        Spacer(Modifier.height(10.dp))
        Row(Modifier.padding(horizontal = 20.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("Ваши чаты", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 20.sp)
            Spacer(Modifier.weight(1f))
            TextButton(onClick = onRefresh) { Text("Обновить", color = Emerald) }
        }
        if (error.isNotBlank()) Text(error, color = Color(0xFFFF7777), modifier = Modifier.padding(horizontal = 20.dp))
        OutlinedTextField(addName, { addName = it }, placeholder = { Text("Ник или ID пользователя") }, singleLine = true, modifier = Modifier.fillMaxWidth().padding(horizontal = 18.dp), colors = fieldColors(), trailingIcon = {
            IconButton(onClick = { if (addName.isNotBlank()) { onAdd(addName.trim()); addName = "" } }) { Icon(Icons.Default.Contacts, null, tint = Emerald) }
        })
        LazyColumn(Modifier.weight(1f).padding(horizontal = 14.dp), contentPadding = PaddingValues(vertical = 8.dp)) {
            items(contacts.filter { it.username.contains(query, true) }, key = { it.id }) { contact ->
                Row(Modifier.fillMaxWidth().padding(vertical = 4.dp).background(Panel, RoundedCornerShape(18.dp)).clickable { onOpen(contact) }.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(48.dp).background(Panel2, CircleShape), Alignment.Center) {
                        Text(contact.username.take(1).uppercase(), color = Emerald, fontWeight = FontWeight.Bold, fontSize = 20.sp)
                    }
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text(contact.username, color = Color.White, fontWeight = FontWeight.SemiBold)
                        Text(if (contact.status == "online") "В сети" else "Не в сети", color = if (contact.status == "online") Emerald else Muted, fontSize = 12.sp)
                    }
                    if (contact.unread > 0) Text(contact.unread.toString(), color = Ink, modifier = Modifier.background(Emerald, CircleShape).padding(horizontal = 9.dp, vertical = 5.dp), fontWeight = FontWeight.Bold)
                }
            }
            if (contacts.isEmpty()) item { Text("Пока нет контактов. Добавь пользователя по нику или ID.", color = Muted, modifier = Modifier.padding(24.dp)) }
        }
        NavigationBar(containerColor = Panel) {
            NavigationBarItem(selected = true, onClick = {}, icon = { Icon(Icons.Default.Chat, null) }, label = { Text("Чаты") })
            NavigationBarItem(selected = false, onClick = onSupport, icon = { Icon(Icons.Default.Contacts, null) }, label = { Text("AI Support") })
            NavigationBarItem(selected = false, onClick = onProfile, icon = { Icon(Icons.Default.Settings, null) }, label = { Text("Профиль") })
        }
    }
}

@Composable
private fun ChatScreen(contact: Contact, me: User, messages: List<ChatMessage>, draft: String, onDraft: (String) -> Unit, onBack: () -> Unit, onSend: () -> Unit) {
    Column(Modifier.fillMaxSize().background(Ink)) {
        Row(Modifier.fillMaxWidth().background(Panel).padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack) { Icon(Icons.Default.ArrowBack, null, tint = Color.White) }
            Column(Modifier.weight(1f)) {
                Text(contact.username, color = Color.White, fontWeight = FontWeight.Bold)
                Text(if (contact.status == "online") "В сети" else "Не в сети", color = Muted, fontSize = 12.sp)
            }
        }
        LazyColumn(Modifier.weight(1f).fillMaxWidth().padding(horizontal = 12.dp), reverseLayout = false, contentPadding = PaddingValues(vertical = 14.dp)) {
            items(messages, key = { it.id }) { msg ->
                Row(Modifier.fillMaxWidth(), horizontalArrangement = if (msg.senderId == me.id) Arrangement.End else Arrangement.Start) {
                    Text(msg.text, color = Color.White, modifier = Modifier.padding(vertical = 4.dp).widthIn(max = 300.dp).background(if (msg.senderId == me.id) Color(0xFF123D2D) else Panel2, RoundedCornerShape(16.dp)).padding(horizontal = 14.dp, vertical = 10.dp))
                }
            }
        }
        Row(Modifier.fillMaxWidth().background(Panel).padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(draft, onDraft, placeholder = { Text("Написать сообщение...") }, modifier = Modifier.weight(1f), maxLines = 4, colors = fieldColors())
            IconButton(onClick = onSend) { Icon(Icons.Default.Send, null, tint = Emerald) }
        }
    }
}

@Composable
private fun ProfileScreen(user: User, onBack: () -> Unit, onLogout: () -> Unit) {
    Column(Modifier.fillMaxSize().background(Ink).padding(22.dp)) {
        IconButton(onClick = onBack) { Icon(Icons.Default.ArrowBack, null, tint = Color.White) }
        Spacer(Modifier.height(20.dp))
        Box(Modifier.size(92.dp).background(Panel2, CircleShape).align(Alignment.CenterHorizontally), Alignment.Center) {
            Text(user.username.take(1).uppercase(), color = Emerald, fontSize = 34.sp, fontWeight = FontWeight.Bold)
        }
        Spacer(Modifier.height(16.dp))
        Text(user.username, color = Color.White, fontSize = 24.sp, fontWeight = FontWeight.Bold, modifier = Modifier.align(Alignment.CenterHorizontally))
        Text(user.dedsecId, color = Muted, modifier = Modifier.align(Alignment.CenterHorizontally))
        Spacer(Modifier.height(28.dp))
        Text("О себе", color = Emerald, fontWeight = FontWeight.Bold)
        Text(user.bio.ifBlank { "Лучший мессенджер для твоих целей!" }, color = Color.White, modifier = Modifier.padding(top = 8.dp))
        Spacer(Modifier.weight(1f))
        OutlinedButton(onClick = onLogout, modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.outlinedButtonColors(contentColor = Emerald)) { Text("Выйти из аккаунта") }
    }
}

@Composable
private fun SupportScreen(input: String, reply: String, onInput: (String) -> Unit, onBack: () -> Unit, onSend: () -> Unit, loading: Boolean) {
    Column(Modifier.fillMaxSize().background(Ink).padding(18.dp)) {
        IconButton(onClick = onBack) { Icon(Icons.Default.ArrowBack, null, tint = Color.White) }
        Text("AI Support", color = Color.White, fontSize = 24.sp, fontWeight = FontWeight.Bold)
        Text("Помощник Cash-Line", color = Muted)
        Spacer(Modifier.height(18.dp))
        if (reply.isNotBlank()) Text(reply, color = Color.White, modifier = Modifier.fillMaxWidth().background(Panel, RoundedCornerShape(16.dp)).padding(16.dp))
        Spacer(Modifier.weight(1f))
        OutlinedTextField(input, onInput, placeholder = { Text("Задай вопрос...") }, modifier = Modifier.fillMaxWidth(), colors = fieldColors())
        Button(onClick = onSend, enabled = !loading && input.isNotBlank(), modifier = Modifier.fillMaxWidth().padding(top = 10.dp), colors = ButtonDefaults.buttonColors(containerColor = Emerald, contentColor = Ink)) { Text(if (loading) "Отправка..." else "Отправить") }
    }
}

@Composable
private fun fieldColors() = OutlinedTextFieldDefaults.colors(
    focusedBorderColor = Emerald, unfocusedBorderColor = Color(0xFF30483B),
    focusedTextColor = Color.White, unfocusedTextColor = Color.White,
    focusedLabelColor = Emerald, unfocusedLabelColor = Muted,
    cursorColor = Emerald, focusedPlaceholderColor = Muted, unfocusedPlaceholderColor = Muted
)
