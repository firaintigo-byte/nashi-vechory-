
// ========================================
// НАШІ ВЕЧОРИ — ОСНОВНИЙ КОД ГРИ
// ========================================

// 1. НАЛАШТУВАННЯ SUPABASE

const SUPABASE_URL = "https://spjvaypchtdikjdcwypb.supabase.co";
const SUPABASE_KEY = "sb_publishable_SqT1mX-IW6taSKGrcrZvsQ_SzkZKQLC";


// 2. ЗМІННІ ГРИ

let roomCode = "";
let playerToken = "";
let playerNumber = 0;
let playerName = "";

let selectedAnswer = "";
let currentQuestions = [];
let currentState = null;
let selectedCategories = [];
let selectedQuestionCount = 20;

let polling = null;
let lastShownQuestion = -1;
let isSubmitting = false;


// 3. ДОПОМІЖНІ ФУНКЦІЇ

function $(id) {
    return document.getElementById(id);
}

function showScreen(screenId) {
    document.querySelectorAll(".screen").forEach(screen => {
        screen.classList.remove("active");
    });

    const screen = $(screenId);

    if (screen) {
        screen.classList.add("active");
    }
}

function showMessage(id, message) {
    const element = $(id);

    if (element) {
        element.textContent = message;
    }
}

function setButtonLoading(id, loading, text = "Зачекай...") {
    const button = $(id);

    if (!button) return;

    if (loading) {
        button.dataset.oldText = button.textContent;
        button.disabled = true;
        button.textContent = text;
    } else {
        button.disabled = false;

        if (button.dataset.oldText) {
            button.textContent = button.dataset.oldText;
        }
    }
}

function normalizeAnswer(answer) {
    return String(answer || "")
        .trim()
        .toLowerCase()
        .replace(/[.,!?;:()[\]{}"'«»„“”]/g, "")
        .replace(/\s+/g, " ");
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}


// 4. ЗАПИТИ ДО SUPABASE

async function supabaseRPC(functionName, parameters) {
    if (
        SUPABASE_URL.includes("ВСТАВ") ||
        SUPABASE_KEY.includes("ВСТАВ")
    ) {
        throw new Error("Спочатку встав налаштування Supabase у app.js");
    }

    const response = await fetch(
        `${SUPABASE_URL.replace(/\/$/, "")}/rest/v1/rpc/${functionName}`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "apikey": SUPABASE_KEY,
                "Authorization": `Bearer ${SUPABASE_KEY}`
            },
            body: JSON.stringify(parameters)
        }
    );

    const result = await response.json().catch(() => null);

    if (!response.ok) {
        throw new Error(
            result?.message ||
            result?.details ||
            result?.hint ||
            `Помилка Supabase: ${response.status}`
        );
    }

    return result;
}


// 5. ЗБЕРЕЖЕННЯ ГРИ

function saveSession() {
    localStorage.setItem("our_evenings_session", JSON.stringify({
        roomCode,
        playerToken,
        playerNumber,
        playerName
    }));
}

function restoreSession() {
    try {
        const saved = JSON.parse(
            localStorage.getItem("our_evenings_session")
        );

        if (!saved) return false;

        roomCode = saved.roomCode;
        playerToken = saved.playerToken;
        playerNumber = saved.playerNumber;
        playerName = saved.playerName;

        return Boolean(roomCode && playerToken);
    } catch {
        return false;
    }
}

function clearSession() {
    localStorage.removeItem("our_evenings_session");

    roomCode = "";
    playerToken = "";
    playerNumber = 0;
    playerName = "";

    currentQuestions = [];
    currentState = null;
    selectedAnswer = "";
    lastShownQuestion = -1;

    stopPolling();
}


// 6. СТВОРЕННЯ КІМНАТИ

async function createRoom() {
    const name = $("playerName")?.value.trim();

    if (!name) {
        showMessage("homeMessage", "Введи своє ім'я ❤️");
        return;
    }

    setButtonLoading("createRoom", true, "Створюємо...");

    try {
        const result = await supabaseRPC("create_game_room", {
            p_player_name: name
        });

        roomCode = String(result.room_code);
        playerToken = result.player_token;
        playerNumber = Number(result.player_number);
        playerName = name;

        saveSession();

        showWaitingScreen();
        startPolling();

    } catch (error) {
        showMessage("homeMessage", error.message);
    } finally {
        setButtonLoading("createRoom", false);
    }
}


// 7. ПРИЄДНАННЯ ДО КІМНАТИ

async function joinRoom() {
    const name = $("playerName")?.value.trim();
    const code = $("roomCode")?.value.trim();

    if (!name) {
        showMessage("homeMessage", "Спочатку введи своє ім'я ❤️");
        return;
    }

    if (!code || !/^\d{6}$/.test(code)) {
        showMessage("homeMessage", "Введи правильний 6-значний код.");
        return;
    }

    setButtonLoading("joinRoom", true, "Приєднуємося...");

    try {
        const result = await supabaseRPC("join_game_room", {
            p_room_code: code,
            p_player_name: name
        });

        roomCode = String(result.room_code);
        playerToken = result.player_token;
        playerNumber = Number(result.player_number);
        playerName = name;

        saveSession();

        showWaitingScreen();
        startPolling();

    } catch (error) {
        showMessage("homeMessage", error.message);
    } finally {
        setButtonLoading("joinRoom", false);
    }
}


// 8. ЕКРАН ОЧІКУВАННЯ

function showWaitingScreen() {
    showScreen("waitingScreen");

    if ($("displayRoomCode")) {
        $("displayRoomCode").textContent = roomCode;
    }

    showMessage(
        "waitingMessage",
        playerNumber === 1
            ? "Ти створив/створила кімнату. Надішли код партнеру ❤️"
            : "Ти приєднався/приєдналася! Чекаємо на початок гри."
    );

    if ($("startGame")) {
        $("startGame").style.display =
            playerNumber === 1 ? "" : "none";
    }
}


// 9. ОТРИМАННЯ СТАНУ ГРИ

async function getGameState() {
    return await supabaseRPC("get_game_state", {
        p_room_code: roomCode,
        p_player_token: playerToken
    });
}


// 10. ОНОВЛЕННЯ ЕКРАНУ ОЧІКУВАННЯ

function updateWaitingStatus(state) {
    const count = Number(state.player_count || 0);

    if ($("playerOneStatus")) {
        $("playerOneStatus").textContent =
            count >= 1 ? "Гравець 1 приєднався ❤️" : "Очікування...";
    }

    if ($("playerTwoStatus")) {
        $("playerTwoStatus").textContent =
            count >= 2 ? "Гравець 2 приєднався ❤️" : "Очікуємо другого гравця...";
    }

    if ($("startGame")) {
        $("startGame").disabled =
            playerNumber !== 1 || count !== 2;
    }
}


// 11. ОПИТУВАННЯ СТАНУ ГРИ

function startPolling() {
    stopPolling();

    refreshGameState();

    polling = setInterval(() => {
        refreshGameState();
    }, 2000);
}

function stopPolling() {
    if (polling) {
        clearInterval(polling);
        polling = null;
    }
}

async function refreshGameState() {
    if (!roomCode || !playerToken) return;

    try {
        const state = await getGameState();

        currentState = state;

        if (state.status === "waiting") {
            if ($("waitingScreen")?.classList.contains("active")) {
                updateWaitingStatus(state);
            }

            return;
        }

        if (state.status === "playing") {
            if (
                $("setupScreen")?.classList.contains("active") &&
                playerNumber === 1
            ) {
                return;
            }

            if (
                $("waitingScreen")?.classList.contains("active") ||
                $("homeScreen")?.classList.contains("active") ||
                $("setupScreen")?.classList.contains("active")
            ) {
                showScreen("gameScreen");
            }

            if (state.revealed) {
                showReveal(state);
            } else if (
                lastShownQuestion !== Number(state.current_question)
            ) {
                showQuestion(state);
            } else if (
                $("answerWaitingScreen")?.classList.contains("active")
            ) {
                return;
            }

            return;
        }

        if (state.status === "finished") {
            showResults(state);
        }

    } catch (error) {
        console.error("Помилка оновлення гри:", error);
    }
}


// 12. ПЕРЕХІД ДО НАЛАШТУВАННЯ ГРИ

function openGameSetup() {
    if (playerNumber !== 1) return;

    if (
        !currentState ||
        Number(currentState.player_count) !== 2
    ) {
        showMessage("waitingMessage", "Потрібно дочекатися другого гравця.");
        return;
    }

    stopPolling();
    renderCategories();
    showScreen("setupScreen");
}


// 13. ВІДОБРАЖЕННЯ КАТЕГОРІЙ

function renderCategories() {
    const container = $("categoryList");

    if (!container) return;

    container.innerHTML = "";

    QUESTION_BANK.forEach((category, index) => {
        const label = document.createElement("label");
        label.className = "category-option";

        label.innerHTML = `
            <input
                type="checkbox"
                value="${index}"
                ${category.adult ? "data-adult='true'" : ""}
            >
            <span>${escapeHTML(category.category)}</span>
        `;

        container.appendChild(label);
    });
}


// 14. ПІДТВЕРДЖЕННЯ НАЛАШТУВАНЬ

async function confirmSetup() {
    if (playerNumber !== 1) return;

    const checkboxes = document.querySelectorAll(
        "#categoryList input[type='checkbox']:checked"
    );

    selectedCategories = Array.from(checkboxes).map(input => {
        return Number(input.value);
    });

    if (selectedCategories.length === 0) {
        showMessage("setupMessage", "Обери хоча б одну категорію.");
        return;
    }

    const adultSelected = selectedCategories.some(index => {
        return QUESTION_BANK[index].adult;
    });

    if (adultSelected && !$("adultConsent")?.checked) {
        showMessage(
            "setupMessage",
            "Для категорії 18+ потрібно підтвердити повноліття."
        );
        return;
    }

    selectedQuestionCount = Number(
        $("questionCount")?.value || 20
    );

    const availableQuestions = [];

    selectedCategories.forEach(index => {
        const category = QUESTION_BANK[index];

        category.questions.forEach(question => {
            availableQuestions.push({
                category: category.category,
                text: question.text,
                options: question.options
            });
        });
    });

    if (availableQuestions.length === 0) {
        showMessage("setupMessage", "У вибраних категоріях немає запитань.");
        return;
    }

    // Перемішування запитань
    for (let i = availableQuestions.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));

        [availableQuestions[i], availableQuestions[j]] =
            [availableQuestions[j], availableQuestions[i]];
    }

    currentQuestions = availableQuestions.slice(
        0,
        Math.min(selectedQuestionCount, availableQuestions.length)
    );

    setButtonLoading("confirmSetup", true, "Запускаємо гру...");

    try {
        await supabaseRPC("start_game_room", {
            p_room_code: roomCode,
            p_player_token: playerToken,
            p_questions: currentQuestions
        });

        showScreen("gameScreen");
        startPolling();

    } catch (error) {
        showMessage("setupMessage", error.message);
    } finally {
        setButtonLoading("confirmSetup", false);
    }
}


// 15. ВІДОБРАЖЕННЯ ЗАПИТАННЯ

function showQuestion(state) {
    const index = Number(state.current_question);
    const questions = state.questions || currentQuestions;

    const question = questions[index];

    if (!question) {
        showMessage("gameMessage", "Не вдалося завантажити запитання.");
        return;
    }

    lastShownQuestion = index;
    selectedAnswer = "";

    showScreen("gameScreen");

    if ($("questionProgress")) {
        $("questionProgress").textContent =
            `Запитання ${index + 1} із ${questions.length}`;
    }

    if ($("matchScore")) {
        $("matchScore").textContent = `❤️ ${state.matches || 0}`;
    }

    if ($("progressBar")) {
        $("progressBar").style.width =
            `${((index + 1) / questions.length) * 100}%`;
    }

    if ($("questionCategory")) {
        $("questionCategory").textContent = question.category || "";
    }

    if ($("questionText")) {
        $("questionText").textContent = question.text;
    }

    if ($("customAnswer")) {
        $("customAnswer").value = "";
    }

    showMessage("gameMessage", "");
    renderAnswerOptions(question.options || []);
}


// 16. ВАРІАНТИ ВІДПОВІДЕЙ

function renderAnswerOptions(options) {
    const container = $("answerOptions");

    if (!container) return;

    container.innerHTML = "";

    options.forEach(option => {
        const button = document.createElement("button");

        button.type = "button";
        button.className = "answer-option";
        button.textContent = option;

        button.addEventListener("click", () => {
            document.querySelectorAll(".answer-option").forEach(item => {
                item.classList.remove("selected");
            });

            button.classList.add("selected");

            selectedAnswer = option;

            if ($("customAnswer")) {
                $("customAnswer").value = "";
            }
        });

        container.appendChild(button);
    });
}


// 17. НАДСИЛАННЯ ВІДПОВІДІ

async function submitAnswer() {
    if (isSubmitting) return;

    const custom = $("customAnswer")?.value.trim();

    const answer = custom || selectedAnswer;

    if (!answer) {
        showMessage("gameMessage", "Спочатку обери або введи відповідь.");
        return;
    }

    if (custom && custom.length > 250) {
        showMessage("gameMessage", "Відповідь має бути до 250 символів.");
        return;
    }

    isSubmitting = true;
    setButtonLoading("submitAnswer", true, "Надсилаємо...");

    try {
        await supabaseRPC("submit_game_answer", {
            p_room_code: roomCode,
            p_player_token: playerToken,
            p_question_number: Number(currentState.current_question),
            p_answer: answer
        });

        showScreen("answerWaitingScreen");

        showMessage(
            "answerWaitingMessage",
            "Твою відповідь збережено ❤️ Чекаємо на відповідь партнера..."
        );

        await refreshGameState();

    } catch (error) {
        showMessage("gameMessage", error.message);
    } finally {
        isSubmitting = false;
        setButtonLoading("submitAnswer", false);
    }
}


// 18. ВІДКРИТТЯ ВІДПОВІДЕЙ

function showReveal(state) {
    const answers = state.answers || [];

    if (answers.length !== 2) return;

    const myAnswer = answers.find(answer => {
        return Number(answer.player_number) === playerNumber;
    });

    const partnerAnswer = answers.find(answer => {
        return Number(answer.player_number) !== playerNumber;
    });

    if (!myAnswer || !partnerAnswer) return;

    const isMatch =
        normalizeAnswer(myAnswer.answer) ===
        normalizeAnswer(partnerAnswer.answer);

    showScreen("revealScreen");

    if ($("myAnswer")) {
        $("myAnswer").textContent = myAnswer.answer;
    }

    if ($("partnerAnswer")) {
        $("partnerAnswer").textContent = partnerAnswer.answer;
    }

    if ($("revealHeart")) {
        $("revealHeart").textContent = isMatch ? "❤️" : "💭";
    }

    if ($("revealTitle")) {
        $("revealTitle").textContent =
            isMatch ? "Ваші думки збіглися!" : "Цього разу різні думки!";
    }

    if ($("matchMessage")) {
        $("matchMessage").textContent =
            isMatch
                ? "Ви отримали одне спільне ❤️"
                : "Різні погляди — теж цікаво!";
    }

    if ($("nextQuestion")) {
        $("nextQuestion").style.display =
            playerNumber === 1 ? "" : "none";
    }

    if ($("matchScore")) {
        $("matchScore").textContent = `❤️ ${state.matches || 0}`;
    }
}


// 19. НАСТУПНЕ ЗАПИТАННЯ

async function nextQuestion() {
    if (playerNumber !== 1) return;

    setButtonLoading("nextQuestion", true, "Переходимо...");

    try {
        await supabaseRPC("advance_game_question", {
            p_room_code: roomCode,
            p_player_token: playerToken
        });

        lastShownQuestion = -1;

        await refreshGameState();

    } catch (error) {
        showMessage("matchMessage", error.message);
        await refreshGameState();
    } finally {
        setButtonLoading("nextQuestion", false);
    }
}


// 20. ФІНАЛЬНИЙ РЕЗУЛЬТАТ

function showResults(state) {
    stopPolling();

    showScreen("resultScreen");

    const score = Number(state.matches || 0);

    if ($("finalScore")) {
        $("finalScore").textContent = `❤️ ${score}`;
    }

    if ($("finalMessage")) {
        $("finalMessage").textContent =
            score >= 10
                ? "Ви неймовірно добре відчуваєте одне одного!"
                : score >= 5
                    ? "У вас багато спільного, але є ще що відкрити!"
                    : "Ваші відмінності роблять вашу історію цікавою!";
    }

    if ($("answerHistory")) {
        $("answerHistory").innerHTML =
            "Дякуємо, що провели цей вечір разом ❤️";
    }
}


// 21. КОПІЮВАННЯ КОДУ КІМНАТИ

async function copyRoomCode() {
    try {
        await navigator.clipboard.writeText(roomCode);

        showMessage("waitingMessage", "Код скопійовано! Надішли його партнеру ❤️");

    } catch {
        showMessage("waitingMessage", `Код вашої гри: ${roomCode}`);
    }
}


// 22. ПОВЕРНЕННЯ НА ГОЛОВНИЙ ЕКРАН

function backHome() {
    stopPolling();
    clearSession();
    showScreen("homeScreen");
}


// 23. ПОВТОРНА ГРА

function playAgain() {
    backHome();
}


// 24. ПІДКЛЮЧЕННЯ КНОПОК

document.addEventListener("DOMContentLoaded", () => {

    $("createRoom")?.addEventListener("click", createRoom);

    $("joinRoom")?.addEventListener("click", joinRoom);

    $("copyRoomCode")?.addEventListener("click", copyRoomCode);

    $("startGame")?.addEventListener("click", openGameSetup);

    $("confirmSetup")?.addEventListener("click", confirmSetup);

    $("submitAnswer")?.addEventListener("click", submitAnswer);

    $("nextQuestion")?.addEventListener("click", nextQuestion);

    $("backHome")?.addEventListener("click", backHome);

    $("playAgain")?.addEventListener("click", playAgain);

    $("roomCode")?.addEventListener("input", event => {
        event.target.value = event.target.value.replace(/\D/g, "").slice(0, 6);
    });

    // Відновлення попередньої сесії
    if (restoreSession()) {
        showWaitingScreen();
        startPolling();
    } else {
        showScreen("homeScreen");
    }

    console.log("Наші вечори: app.js завантажено ❤️");
});
