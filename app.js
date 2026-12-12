const RATE_URL = "https://open.er-api.com/v6/latest/USD";
const REFRESH_INTERVAL = 60_000;
const QUOTE_PAIRS = [
  { pair: "EUR/USD", base: "EUR", quote: "USD", label: "Euro" },
  { pair: "GBP/USD", base: "GBP", quote: "USD", label: "British pound" },
  { pair: "USD/JPY", base: "USD", quote: "JPY", label: "Japanese yen" },
  { pair: "AUD/USD", base: "AUD", quote: "USD", label: "Australian dollar" },
  { pair: "USD/CAD", base: "USD", quote: "CAD", label: "Canadian dollar" },
  { pair: "USD/CHF", base: "USD", quote: "CHF", label: "Swiss franc" },
];
const TASKS_KEY = "zaga.tasks.v1";
const PREVIOUS_RATES_KEY = "zaga.previous-rates.v1";
const rates = new Map();
let previousRates = loadStoredRates();
let rateRequestInFlight = false;

const quoteGrid = document.querySelector("#quote-grid");
const statusMessage = document.querySelector("#market-status");
const statusDot = document.querySelector("#market-status-dot");
const updatedMessage = document.querySelector("#market-updated");
const refreshButton = document.querySelector("#refresh-markets");
const chatForm = document.querySelector("#chat-form");
const chatInput = document.querySelector("#chat-input");
const chatMessages = document.querySelector("#chat-messages");
const taskForm = document.querySelector("#task-form");
const taskInput = document.querySelector("#task-input");
const taskList = document.querySelector("#task-list");
const taskCount = document.querySelector("#task-count");
const emptyTasks = document.querySelector("#empty-tasks");

function loadStoredRates() {
  try {
    const saved = JSON.parse(localStorage.getItem(PREVIOUS_RATES_KEY) || "{}");
    return saved && typeof saved === "object" ? saved : {};
  } catch (error) {
    console.warn("Could not read the previous forex snapshot.", error);
    return {};
  }
}

function getPairValue(pair, rateData) {
  const baseRate = rateData[pair.base];
  const quoteRate = rateData[pair.quote];
  if (typeof baseRate !== "number" || typeof quoteRate !== "number" || baseRate <= 0) return null;
  return quoteRate / baseRate;
}

function formatRate(value, pair) {
  const digits = pair.quote === "JPY" ? 3 : 5;
  return value.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function renderQuotes() {
  quoteGrid.replaceChildren();
  for (const pair of QUOTE_PAIRS) {
    const value = rates.get(pair.pair);
    const card = document.createElement("article");
    card.className = "quote-card";
    if (value === undefined) {
      card.innerHTML = `<div class="quote-pair"><span class="currency-mark">${pair.base.slice(0, 1)}</span>${pair.pair}</div><p class="quote-value">—</p><p class="quote-change">Rate unavailable</p>`;
    } else {
      const previous = previousRates[pair.pair];
      let changeText = "Session baseline saved";
      let changeClass = "";
      if (typeof previous === "number" && previous > 0) {
        const change = ((value - previous) / previous) * 100;
        if (Math.abs(change) < 0.00005) changeText = "No change since last check";
        else {
          changeText = `${change > 0 ? "+" : ""}${change.toFixed(3)}% since last check`;
          changeClass = change > 0 ? "positive" : "negative";
        }
      }
      card.innerHTML = `<div class="quote-pair"><span class="currency-mark">${pair.base.slice(0, 1)}</span>${pair.pair}</div><p class="quote-value">${formatRate(value, pair)}</p><p class="quote-change ${changeClass}">${changeText}</p>`;
    }
    quoteGrid.append(card);
  }
}

async function fetchRates() {
  if (rateRequestInFlight) return;
  rateRequestInFlight = true;
  refreshButton.classList.add("loading");
  refreshButton.disabled = true;
  statusDot.classList.remove("error");
  statusMessage.textContent = "Refreshing reference rates…";

  try {
    const response = await fetch(RATE_URL, { cache: "no-store" });
    if (!response.ok) throw new Error(`Rates provider returned HTTP ${response.status}.`);
    const result = await response.json();
    if (result.result !== "success" || !result.rates || typeof result.rates !== "object") {
      throw new Error("Rates provider returned an invalid response.");
    }

    const snapshots = {};
    for (const pair of QUOTE_PAIRS) {
      const value = getPairValue(pair, result.rates);
      if (value !== null && Number.isFinite(value)) {
        rates.set(pair.pair, value);
        snapshots[pair.pair] = value;
      }
    }
    if (rates.size === 0) throw new Error("No requested currency pairs were available.");
    renderQuotes();

    try {
      localStorage.setItem(PREVIOUS_RATES_KEY, JSON.stringify(snapshots));
      previousRates = snapshots;
    } catch (error) {
      console.warn("Could not save the forex snapshot on this device.", error);
    }

    const timestamp = result.time_last_update_utc
      ? new Date(result.time_last_update_utc)
      : null;
    const providerTime = timestamp && !Number.isNaN(timestamp.getTime())
      ? `Provider update: ${timestamp.toLocaleString()}`
      : "Latest available provider update";
    statusMessage.textContent = "Rates loaded";
    updatedMessage.textContent = `${providerTime}. Auto-check every 60s. Rates are indicative reference values, not executable prices.`;
  } catch (error) {
    console.error("Could not refresh forex reference rates.", error);
    statusDot.classList.add("error");
    statusMessage.textContent = "Rates unavailable";
    updatedMessage.textContent = "Could not reach the rates provider. Check your connection and try refresh. Rates may be delayed; they are indicative, not executable prices.";
    if (rates.size === 0) {
      quoteGrid.innerHTML = `<div class="quote-error">Live rates could not be loaded. Please check your connection and use the refresh button to try again.</div>`;
    } else {
      renderQuotes();
    }
  } finally {
    rateRequestInFlight = false;
    refreshButton.classList.remove("loading");
    refreshButton.disabled = false;
  }
}

function createMessage(text, sender) {
  const article = document.createElement("article");
  article.className = `message ${sender}-message`;
  const avatar = document.createElement("div");
  avatar.className = "message-avatar";
  avatar.setAttribute("aria-hidden", "true");
  avatar.textContent = sender === "assistant" ? "Z" : "Y";
  const content = document.createElement("div");
  content.className = "message-content";
  const paragraph = document.createElement("p");
  paragraph.textContent = text;
  const time = document.createElement("time");
  time.className = "message-time";
  time.textContent = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  content.append(paragraph, time);
  article.append(avatar, content);
  chatMessages.append(article);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function normalizePair(text) {
  const cleaned = text.toUpperCase().replace(/[^A-Z/]/g, "");
  const currencies = ["EUR", "USD", "GBP", "JPY", "AUD", "CAD", "CHF"];
  for (const pair of QUOTE_PAIRS) {
    if (cleaned.includes(pair.pair) || cleaned.includes(`${pair.base}${pair.quote}`)) return pair;
  }
  const found = cleaned.match(new RegExp(`(${currencies.join("|")})/?(${currencies.join("|")})`));
  if (!found) return null;
  return QUOTE_PAIRS.find(pair => pair.base === found[1] && pair.quote === found[2])
    || QUOTE_PAIRS.find(pair => pair.base === found[2] && pair.quote === found[1]);
}

function answerPair(pair) {
  const value = rates.get(pair.pair);
  if (value === undefined) return `${pair.pair} is on the watchlist, but its latest rate is not available right now. Try refreshing the rates panel.`;
  const previous = previousRates[pair.pair];
  const change = typeof previous === "number" && previous > 0
    ? ((value - previous) / previous) * 100
    : null;
  const movement = change === null
    ? "I don’t have a prior local snapshot to compare yet."
    : Math.abs(change) < 0.00005
      ? "It’s unchanged from the last local check."
      : `It’s ${change > 0 ? "up" : "down"} ${Math.abs(change).toFixed(3)}% versus the prior local snapshot.`;
  return `${pair.pair} is ${formatRate(value, pair)} (${pair.quote} for 1 ${pair.base}). ${movement} This is an indicative reference rate; the provider may update less often than the 60-second refresh check.`;
}

function solveSimpleMath(text) {
  const match = text.trim().match(/^(?:what is |calculate )?(-?\d+(?:\.\d+)?)\s*([+\-*/×÷])\s*(-?\d+(?:\.\d+)?)\??$/i);
  if (!match) return null;
  const left = Number(match[1]);
  const right = Number(match[3]);
  const operator = match[2];
  if ((operator === "/" || operator === "÷") && right === 0) return "Division by zero is undefined. Try a different divisor.";
  const result = operator === "+" ? left + right
    : operator === "-" ? left - right
      : operator === "*" || operator === "×" ? left * right
        : left / right;
  return `${left} ${operator} ${right} = ${Number.isFinite(result) ? Number(result.toPrecision(10)) : "an undefined result"}.`;
}

function parseTaskCommand(text) {
  const match = text.match(/^(?:add (?:a )?task:?\s+|remind me to\s+|i need to\s+|my task is\s+)(.+)$/i);
  return match ? match[1].trim() : null;
}

function makeAnswer(text) {
  const lower = text.toLowerCase();
  const pair = normalizePair(text);
  if (pair && /(rate|price|quote|market|forex|exchange|how much|what is|check)/i.test(text)) {
    return answerPair(pair);
  }

  if (/\b(list|show|what are|view)\b.*\b(tasks|to-?dos|my list)\b|\bmy tasks\b/i.test(text)) {
    const tasks = readTasks();
    if (!tasks.length) return "Your task list is clear. Tell me “Add task: …” or use the task box to add something.";
    const remaining = tasks.filter(task => !task.done);
    if (!remaining.length) return `You’ve completed all ${tasks.length} ${tasks.length === 1 ? "task" : "tasks"}. Nice work.`;
    return `You have ${remaining.length} ${remaining.length === 1 ? "task" : "tasks"} to do:\n${remaining.map((task, index) => `${index + 1}. ${task.title}`).join("\n")}`;
  }

  const taskTitle = parseTaskCommand(text);
  if (taskTitle) {
    if (!addTask(taskTitle)) return "I couldn’t save that task on this device. Check your browser’s storage settings and try again.";
    return `Added “${taskTitle}” to your task list. You can check it off whenever it’s done.`;
  }

  const mathAnswer = solveSimpleMath(text);
  if (mathAnswer) return mathAnswer;

  if (/\b(forex|fx market|currency market|exchange rates|market overview|market analysis)\b/i.test(text)) {
    const quotes = QUOTE_PAIRS
      .filter(item => rates.has(item.pair))
      .map(item => `${item.pair} ${formatRate(rates.get(item.pair), item)}`);
    if (!quotes.length) return "I can’t reach the forex reference feed at the moment. The watchlist has a refresh button if you’d like to try again.";
    return `Here’s the latest available reference snapshot: ${quotes.join(" · ")}. These are indicative rates, not live executable prices. A short-term trend needs reliable historical data; I only compare against a prior snapshot saved on this device, so I can’t infer a broader market direction.`;
  }

  if (/\b(quantum computing|quantum computer)\b/i.test(lower)) {
    return "A regular computer stores information as bits (0 or 1). A quantum computer uses quantum bits, which can behave like combinations of states and can be linked through entanglement. That can help with a few specialized problems, but it doesn’t make quantum computers faster at everything.";
  }
  if (/\b(art|painting|creativity|creative)\b/i.test(lower)) {
    return "Art can be a way to notice, interpret, and communicate an experience. If you’re looking for a practical starting point, pick one subject, limit yourself to two or three materials, and make a quick first draft before judging it. Is there a style or project you have in mind?";
  }
  if (/\b(science|photosynthesis|gravity|climate|atom|biology|physics)\b/i.test(lower)) {
    return "Happy to explore that. A useful way into a science question is to separate what we observe, what might explain it, and what evidence would test the explanation. Tell me the specific topic and I’ll break it down in plain language.";
  }
  if (/\b(technology|tech|programming|computer|internet|ai|artificial intelligence)\b/i.test(lower)) {
    return "Technology is easier to understand when we break it into inputs, processing, and outputs. Tell me which tool, concept, or problem you’re curious about and I’ll explain it step by step.";
  }
  if (/\b(stressed|overwhelmed|difficult day|bad day|can't cope|cannot cope)\b/i.test(lower)) {
    return "That sounds like a lot to carry. It may help to pause, take one slow breath, and choose just the next small thing—not the whole day. If you want, tell me what’s weighing on you and we can sort it into manageable steps.";
  }
  if (/\b(plan|organize|schedule|routine|priorit|procrastinat)\b/i.test(lower)) {
    return "Let’s make it manageable: write down everything on your mind, pick the one thing that matters most today, then choose a first step small enough to do in ten minutes. I can also add tasks to your list—try “Add task: …”.";
  }
  if (/^(hi|hello|hey|good morning|good afternoon|good evening)\b/i.test(lower)) {
    return "Hi! I’m here for questions, ideas, quick maths, task planning, and forex reference rates. What would be useful right now?";
  }
  if (/\b(help|what can you do|capabilities)\b/i.test(lower)) {
    return "I can help with quick arithmetic, explain common tech and science ideas, offer creative prompts or everyday planning suggestions, save and list tasks, and show indicative forex reference rates. I work without an external AI service, so for a broad or current factual question, share details and I’ll do my best—or help you find what to verify.";
  }
  return "I’m listening. I can help break a problem into steps, talk through everyday decisions, explore a tech/science/art topic, do a quick calculation, manage a task, or check forex reference rates. Share a little more context and we’ll work through it together.";
}

function readTasks() {
  try {
    const tasks = JSON.parse(localStorage.getItem(TASKS_KEY) || "[]");
    if (!Array.isArray(tasks)) return [];
    return tasks.filter(task =>
      task && typeof task.id === "string" && typeof task.title === "string" && typeof task.done === "boolean"
    );
  } catch (error) {
    console.warn("Could not read saved tasks.", error);
    return [];
  }
}

function saveTasks(tasks) {
  try {
    localStorage.setItem(TASKS_KEY, JSON.stringify(tasks));
    return true;
  } catch (error) {
    console.error("Could not save tasks on this device.", error);
    createMessage("I couldn’t save that task on this device. Check your browser’s storage settings and try again.", "assistant");
    return false;
  }
}

function renderTasks() {
  const tasks = readTasks();
  taskList.replaceChildren();
  taskCount.textContent = String(tasks.filter(task => !task.done).length);
  emptyTasks.hidden = tasks.length > 0;
  for (const task of tasks) {
    const item = document.createElement("li");
    item.className = `task-item${task.done ? " done" : ""}`;
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "task-check";
    checkbox.checked = task.done;
    checkbox.setAttribute("aria-label", `${task.done ? "Mark as not done" : "Complete"}: ${task.title}`);
    checkbox.addEventListener("change", () => updateTask(task.id, { done: checkbox.checked }));
    const title = document.createElement("span");
    title.className = "task-title";
    title.textContent = task.title;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "delete-task";
    remove.setAttribute("aria-label", `Delete task: ${task.title}`);
    remove.textContent = "×";
    remove.addEventListener("click", () => deleteTask(task.id));
    item.append(checkbox, title, remove);
    taskList.append(item);
  }
}

function addTask(title) {
  const cleaned = title.trim().slice(0, 120);
  if (!cleaned) return false;
  const tasks = readTasks();
  const id = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random()}`;
  tasks.unshift({ id, title: cleaned, done: false });
  if (!saveTasks(tasks)) return false;
  renderTasks();
  return true;
}

function updateTask(id, changes) {
  const tasks = readTasks().map(task => task.id === id ? { ...task, ...changes } : task);
  if (saveTasks(tasks)) renderTasks();
}

function deleteTask(id) {
  const tasks = readTasks().filter(task => task.id !== id);
  if (saveTasks(tasks)) renderTasks();
}

chatForm.addEventListener("submit", event => {
  event.preventDefault();
  const text = chatInput.value.trim();
  if (!text) return;
  createMessage(text, "user");
  chatInput.value = "";
  createMessage(makeAnswer(text), "assistant");
});

document.querySelectorAll(".suggestion-chip").forEach(button => {
  button.addEventListener("click", () => {
    chatInput.value = button.dataset.prompt || "";
    chatInput.focus();
    chatForm.requestSubmit();
  });
});

taskForm.addEventListener("submit", event => {
  event.preventDefault();
  if (addTask(taskInput.value)) taskInput.value = "";
});

document.querySelector("#clear-completed").addEventListener("click", () => {
  const tasks = readTasks().filter(task => !task.done);
  if (saveTasks(tasks)) renderTasks();
});

refreshButton.addEventListener("click", fetchRates);

function updateClock() {
  document.querySelector("#local-time").textContent = new Intl.DateTimeFormat([], {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date());
}

renderTasks();
updateClock();
setInterval(updateClock, 30_000);
fetchRates();
setInterval(fetchRates, REFRESH_INTERVAL);
