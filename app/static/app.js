let token = "";
let currentUser = null;
let offset = 0;
let search = "";
let listRequest = 0;
let detailRequest = 0;
let activeTopic = null;
let editingId = null;
const editDialog = document.querySelector("#edit-dialog");
const limit = 10;
const topics = document.querySelector("#topics");
const notice = document.querySelector("#notice");

function showNotice(message, error = false) {
    notice.textContent = message;
    notice.classList.toggle("error", error);
    notice.hidden = false;
}

function updateAccount() {
    document.querySelector("#auth-panel").hidden = currentUser !== null;
    document.querySelector("#profile-panel").hidden = currentUser === null;
    document.querySelector("#create-panel").hidden = currentUser === null;
    document.querySelector("#profile-name").textContent = currentUser ? currentUser.username : "";
    document.querySelector("#profile-role").textContent = currentUser && currentUser.role === "admin" ? "Администратор" : "Пользователь";
    updateMessageForm();
    if (!currentUser && editDialog.open) editDialog.close();
}

async function api(path, options = {}) {
    const headers = new Headers(options.headers);
    if (options.body) headers.set("Content-Type", "application/json");
    if (token) headers.set("Authorization", "Bearer " + token);
    let response;
    try {
        response = await fetch(path, { ...options, headers, credentials: "omit" });
    } catch {
        throw new Error("Сервер недоступен. Проверьте подключение и попробуйте ещё раз.");
    }
    const data = response.status === 204 ? null : await response.json();
    if (!response.ok) {
        if (response.status === 401 && token) {
            token = "";
            currentUser = null;
            updateAccount();
            document.querySelectorAll(".topic .actions").forEach(actions => actions.remove());
        }
        const messages = {
            400: "Проверьте заполненные поля",
            401: "Войдите в аккаунт или проверьте логин и пароль",
            403: "У вас нет прав на это действие",
            404: "Тема не найдена. Возможно, её уже удалили",
            409: "Действие невозможно из-за конфликта данных",
            429: "Слишком много попыток входа. Подождите минуту",
        };
        let message = messages[response.status] || "Не удалось выполнить запрос";
        if (data && data.error) message += ": " + data.error;
        throw new Error(message);
    }
    return data;
}

function renderTopic(topic) {
    const card = document.createElement("article");
    card.className = "topic";
    const meta = document.createElement("div");
    meta.className = "topic-meta";
    const number = document.createElement("span");
    number.textContent = "Тема №" + topic.id;
    const badge = document.createElement("span");
    badge.className = topic.status === "closed" ? "badge closed" : "badge";
    badge.textContent = topic.status === "closed" ? "Закрыта" : "Открыта";
    meta.append(number, badge);
    const title = document.createElement("h3");
    const link = document.createElement("a");
    link.href = "#topic=" + topic.id;
    link.textContent = topic.title;
    title.append(link);
    const author = document.createElement("p");
    author.className = "muted";
    author.textContent = "Автор: " + topic.author;
    card.append(meta, title, author);
    if (currentUser && (topic.owner_id === currentUser.id || currentUser.role === "admin")) {
        const actions = document.createElement("div");
        actions.className = "actions";
        const editButton = document.createElement("button");
        editButton.type = "button";
        editButton.className = "secondary";
        editButton.textContent = "Редактировать";
        editButton.addEventListener("click", () => openEditor(topic));
        actions.append(editButton);
        const button = document.createElement("button");
        button.type = "button";
        button.className = "secondary danger";
        button.textContent = "Удалить";
        button.addEventListener("click", async () => {
            if (!confirm("Удалить тему и все её сообщения?")) return;
            button.disabled = true;
            try {
                await api("/api/topics/" + topic.id, { method: "DELETE" });
                if (location.hash) location.hash = "";
                else await loadTopics();
                showNotice("Тема удалена.");
            } catch (error) {
                showNotice(error.message, true);
            } finally {
                button.disabled = false;
            }
        });
        actions.append(button);
        card.append(actions);
    }
    return card;
}

async function loadTopics() {
    const request = ++listRequest;
    const state = document.querySelector("#list-state");
    state.textContent = "Загружаем темы…";
    document.querySelector("#previous").disabled = true;
    document.querySelector("#next").disabled = true;
    try {
        const params = new URLSearchParams({ limit, offset, order: "desc" });
        if (search) params.set("q", search);
        const data = await api("/api/topics?" + params);
        if (request !== listRequest) return;
        if (data.length === 0 && offset > 0) {
            offset = Math.max(0, offset - limit);
            return loadTopics();
        }
        topics.replaceChildren(...data.map(renderTopic));
        state.textContent = data.length ? "Тем на странице: " + data.length : "Тем пока нет. Создайте первую или измените поиск.";
        document.querySelector("#page").textContent = "Страница " + (offset / limit + 1);
        document.querySelector("#previous").disabled = offset === 0;
        document.querySelector("#next").disabled = data.length < limit;
    } catch (error) {
        if (request !== listRequest) return;
        state.textContent = "Не удалось загрузить список. Нажмите «Обновить», чтобы попробовать снова.";
        showNotice(error.message, true);
    }
}

document.querySelector("#auth-form").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const register = event.submitter && event.submitter.value === "register";
    const body = JSON.stringify({ username: form.elements.username.value.trim(), password: form.elements.password.value });
    const buttons = form.querySelectorAll("button");
    buttons.forEach(button => button.disabled = true);
    token = "";
    try {
        if (register) await api("/auth/register", { method: "POST", body });
        const result = await api("/auth/login", { method: "POST", body });
        token = result.access_token;
        currentUser = await api("/auth/me");
        form.reset();
        document.querySelector("#author").value = currentUser.username;
        document.querySelector("#message-author").value = currentUser.username;
        updateAccount();
        await showPage();
        showNotice(register ? "Аккаунт создан. Вы вошли в форум." : "Вы вошли в форум.");
    } catch (error) {
        token = "";
        currentUser = null;
        updateAccount();
        form.elements.password.value = "";
        showNotice(error.message, true);
    } finally {
        buttons.forEach(button => button.disabled = false);
    }
});

document.querySelector("#logout").addEventListener("click", () => {
    token = "";
    currentUser = null;
    document.querySelector("#create-form").reset();
    document.querySelector("#message-form").reset();
    updateAccount();
    showPage();
    showNotice("Вы вышли из аккаунта.");
});

document.querySelector("#create-form").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector("button");
    button.disabled = true;
    try {
        const created = await api("/api/topics", {
            method: "POST",
            body: JSON.stringify({ title: form.elements.title.value, author: form.elements.author.value }),
        });
        form.elements.title.value = "";
        offset = 0;
        search = "";
        document.querySelector("#search").value = "";
        location.hash = "topic=" + created.id;
        showNotice("Тема создана.");
    } catch (error) {
        showNotice(error.message, true);
    } finally {
        button.disabled = false;
    }
});

document.querySelector("#search-form").addEventListener("submit", event => {
    event.preventDefault();
    search = document.querySelector("#search").value.trim();
    offset = 0;
    loadTopics();
});
document.querySelector("#refresh").addEventListener("click", () => loadTopics());
document.querySelector("#previous").addEventListener("click", () => { offset = Math.max(0, offset - limit); loadTopics(); });
document.querySelector("#next").addEventListener("click", () => { offset += limit; loadTopics(); });
function updateMessageForm() {
    const canWrite = currentUser !== null && activeTopic !== null && activeTopic.status === "open";
    document.querySelector("#message-form").hidden = !canWrite;
    document.querySelector("#message-hint").textContent = activeTopic && activeTopic.status === "closed"
        ? "Тема закрыта. Добавлять сообщения нельзя."
        : currentUser ? "" : "Войдите, чтобы добавить сообщение.";
}

function openEditor(topic) {
    editingId = topic.id;
    const form = document.querySelector("#edit-form");
    form.elements.title.value = topic.title;
    form.elements.author.value = topic.author;
    form.elements.status.value = topic.status;
    document.querySelector("#edit-error").hidden = true;
    editDialog.showModal();
}

function renderMessage(message) {
    const card = document.createElement("article");
    card.className = "topic";
    const author = document.createElement("h3");
    author.textContent = message.author;
    const date = document.createElement("p");
    date.className = "hint";
    date.textContent = new Date(message.created_at).toLocaleString("ru-RU");
    const text = document.createElement("p");
    text.className = "message-text";
    text.textContent = message.text;
    card.append(author, date, text);
    return card;
}

async function loadDetail(id, background = false) {
    const request = ++detailRequest;
    const state = document.querySelector("#detail-state");
    if (!background) {
        state.textContent = "Загружаем тему…";
        document.querySelector("#detail-topic").replaceChildren();
        document.querySelector("#discussion").hidden = true;
        activeTopic = null;
        updateMessageForm();
    }
    try {
        const topic = await api("/api/topics/" + id);
        const messages = await api("/api/topics/" + id + "/messages");
        if (request !== detailRequest) return;
        activeTopic = topic;
        document.querySelector("#detail-topic").replaceChildren(renderTopic(topic));
        document.querySelector("#messages").replaceChildren(...messages.map(renderMessage));
        document.querySelector("#messages-state").textContent = messages.length ? "Сообщений: " + messages.length : "Сообщений пока нет. Начните обсуждение!";
        state.textContent = "";
        document.querySelector("#discussion").hidden = false;
        updateMessageForm();
    } catch (error) {
        if (request !== detailRequest) return;
        state.textContent = error.message;
        activeTopic = null;
        document.querySelector("#detail-topic").replaceChildren();
        document.querySelector("#discussion").hidden = true;
        updateMessageForm();
        showNotice(error.message, true);
    }
}

async function showPage() {
    const match = /^#topic=([1-9][0-9]*)$/.exec(location.hash);
    const isDetail = location.hash !== "" && location.hash !== "#";
    document.querySelector("#list-panel").hidden = isDetail;
    document.querySelector("#detail-panel").hidden = !isDetail;
    if (isDetail && match) {
        await loadDetail(match[1]);
    } else {
        detailRequest++;
        activeTopic = null;
        document.querySelector("#discussion").hidden = true;
        document.querySelector("#detail-topic").replaceChildren();
        updateMessageForm();
        if (isDetail) document.querySelector("#detail-state").textContent = "Некорректный адрес темы. Вернитесь к списку.";
        else await loadTopics();
    }
}

document.querySelector("#edit-form").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector("button[type=submit]");
    button.disabled = true;
    try {
        await api("/api/topics/" + editingId, {
            method: "PATCH",
            body: JSON.stringify({ title: form.elements.title.value, author: form.elements.author.value, status: form.elements.status.value }),
        });
        editDialog.close();
        await showPage();
        showNotice("Изменения сохранены.");
    } catch (error) {
        const message = document.querySelector("#edit-error");
        message.textContent = error.message;
        message.hidden = false;
        showNotice(error.message, true);
    } finally {
        button.disabled = false;
    }
});
document.querySelector("#edit-cancel").addEventListener("click", () => editDialog.close());
document.querySelector("#detail-refresh").addEventListener("click", () => showPage());
document.querySelector("#message-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (!activeTopic) return;
    const id = activeTopic.id;
    const form = event.currentTarget;
    const button = form.querySelector("button");
    button.disabled = true;
    try {
        await api("/api/topics/" + id + "/messages", {
            method: "POST",
            body: JSON.stringify({ author: form.elements.author.value, text: form.elements.text.value }),
        });
        form.elements.text.value = "";
        if (location.hash === "#topic=" + id) await loadDetail(id);
        showNotice("Сообщение добавлено.");
    } catch (error) {
        showNotice(error.message, true);
    } finally {
        button.disabled = false;
    }
});
window.addEventListener("hashchange", () => showPage());

let updateTimer;
let eventSource;

function refreshPage() {
    const match = /^#topic=([1-9][0-9]*)$/.exec(location.hash);
    if (match) loadDetail(match[1], true);
    else if (!location.hash || location.hash === "#") loadTopics();
}

function connectEvents() {
    eventSource = new EventSource("/api/events");
    const state = document.querySelector("#live-state");
    eventSource.onopen = () => {
        state.textContent = "● Обновления подключены. Новые темы и сообщения появляются автоматически.";
        refreshPage();
    };
    eventSource.onerror = () => {
        state.textContent = "Связь с обновлениями потеряна. Переподключаемся…";
    };
    eventSource.onmessage = event => {
        const data = JSON.parse(event.data);
        const match = /^#topic=([1-9][0-9]*)$/.exec(location.hash);
        if (match && Number(match[1]) !== data.topic_id) return;
        if (!match && data.action === "message") return;
        clearTimeout(updateTimer);
        updateTimer = setTimeout(refreshPage, 150);
    };
}

window.addEventListener("pagehide", () => {
    clearTimeout(updateTimer);
    eventSource.close();
});
window.addEventListener("pageshow", event => {
    if (event.persisted) connectEvents();
});
updateAccount();
showPage();
connectEvents();
