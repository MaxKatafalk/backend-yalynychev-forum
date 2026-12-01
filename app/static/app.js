let token = "";
let currentUser = null;
let offset = 0;
let search = "";
let listRequest = 0;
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
            topics.querySelectorAll("button").forEach(button => button.remove());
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
    title.textContent = topic.title;
    const author = document.createElement("p");
    author.className = "muted";
    author.textContent = "Автор: " + topic.author;
    card.append(meta, title, author);
    if (currentUser && (topic.owner_id === currentUser.id || currentUser.role === "admin")) {
        const actions = document.createElement("div");
        actions.className = "actions";
        const button = document.createElement("button");
        button.type = "button";
        button.className = "secondary danger";
        button.textContent = "Удалить";
        button.addEventListener("click", async () => {
            if (!confirm("Удалить тему и все её сообщения?")) return;
            button.disabled = true;
            try {
                await api("/api/topics/" + topic.id, { method: "DELETE" });
                await loadTopics();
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
        const params = new URLSearchParams({ limit, offset });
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
        updateAccount();
        await loadTopics();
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
    updateAccount();
    loadTopics();
    showNotice("Вы вышли из аккаунта.");
});

document.querySelector("#create-form").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector("button");
    button.disabled = true;
    try {
        await api("/api/topics", {
            method: "POST",
            body: JSON.stringify({ title: form.elements.title.value, author: form.elements.author.value }),
        });
        form.elements.title.value = "";
        offset = 0;
        search = "";
        document.querySelector("#search").value = "";
        await loadTopics();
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
updateAccount();
loadTopics();
