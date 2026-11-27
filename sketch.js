// One prompt in, 20 poster items out, through the Replicate proxy.
// https://editor.p5js.org/dano/sketches/4arclMflQ
//
// Wordbook (vocabulary notebook / sketchbook of words):
// - Star an item to save it into the wordbook.
// - Type a word in the wordbook box to add it by hand.
// - Each word can hold linked words (associations / 联想词).
// - When you search, words from the wordbook — and their linked words —
//   come first, before the new generated items.
// - The wordbook is saved in localStorage, so it is still there when you
//   reopen the page. Export downloads a JSON backup; Import restores it.

const replicateProxy =
  "https://replicateproxy-tc5vweqxmq-uc.a.run.app/create_n_get";

const modelVersion =
  "meta/meta-llama-3-8b-instruct:5a6809ca6288247d06daf6365557e5e429063f32a21146b2a807c682652136b8";

const savedKey = "poster-saved-words"; // old format, plain word list
const wordbookKey = "poster-wordbook-v1";
let wordbook = loadWordbook(); // [{ word: string, links: string[] }]
const saved = new Set(wordbook.map((entry) => entry.word));

let promptField;
let askButton;
let replyDiv;
let wordbookList;
let addWordField;
let busy = false;

function setup() {
  noCanvas();

  const box = createDiv();
  box.class("saved-box");
  box.parent(document.body);
  createElement("h2", "Wordbook").parent(box);
  createP("Sketchbook of words. Saved here — still here when you reopen.")
    .class("wordbook-note")
    .parent(box);

  // Manual add: type a word, press Add (or Enter).
  const addRow = createDiv();
  addRow.class("wordbook-add");
  addRow.parent(box);
  addWordField = createInput("");
  addWordField.attribute("placeholder", "Add a word…");
  addWordField.parent(addRow);
  addWordField.elt.addEventListener("keydown", (event) => {
    if (event.key === "Enter") addWordFromField();
  });
  const addButton = createButton("Add");
  addButton.parent(addRow);
  addButton.mousePressed(addWordFromField);

  // Export a JSON backup / import it back, so the wordbook can move
  // to another browser or survive a cleared cache.
  const ioRow = createDiv();
  ioRow.class("wordbook-io");
  ioRow.parent(box);
  const exportButton = createButton("Export");
  exportButton.parent(ioRow);
  exportButton.mousePressed(() => saveJSON(wordbook, "wordbook.json"));
  const importInput = createFileInput(handleImport);
  importInput.parent(ioRow);

  wordbookList = createElement("ul");
  wordbookList.class("wordbook-list");
  wordbookList.parent(box);
  renderWordbook();

  createElement("h1", "20 items");
  createP("One prompt. Twenty short items for a poster. Star one to keep it.").class(
    "note"
  );

  promptField = createInput("dance");
  promptField.elt.addEventListener("keydown", (event) => {
    if (event.key === "Enter") ask();
  });

  askButton = createButton("Ask");
  askButton.mousePressed(ask);

  replyDiv = createDiv("");
  replyDiv.class("reply");
  showPlaceholder("The 20 items will show up here.");
}

async function ask() {
  if (busy) return;

  const theme = promptField.value().trim();
  if (!theme) {
    showPlaceholder("Type a prompt first.");
    return;
  }

  busy = true;
  askButton.elt.disabled = true;
  showPlaceholder("Asking Replicate...");

  try {
    // Wordbook first: the theme's own word, its linked words, and any
    // entry whose word or link matches the theme.
    const priority = priorityWordsFor(theme);
    const text = await askForText(theme, priority);
    const items = itemsFromText(text);
    if (items.length === 0 && priority.length === 0) {
      showPlaceholder("No items came back. Try again.");
      return;
    }
    showItems(items, priority);
  } catch (error) {
    showPlaceholder(error.message);
  } finally {
    busy = false;
    askButton.elt.disabled = false;
  }
}

// Words from the wordbook that match this search, links included.
// Exact word match first, then link matches, in wordbook order.
function priorityWordsFor(theme) {
  const needle = theme.toLowerCase();
  const out = [];
  const seen = new Set();
  const push = (word) => {
    const key = word.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(word);
    }
  };
  for (const entry of wordbook) {
    if (entry.word.toLowerCase() === needle) {
      push(entry.word);
      entry.links.forEach(push);
    }
  }
  for (const entry of wordbook) {
    const wordHit =
      entry.word.toLowerCase().includes(needle) ||
      needle.includes(entry.word.toLowerCase());
    const linkHits = entry.links.filter(
      (link) =>
        link.toLowerCase().includes(needle) ||
        needle.includes(link.toLowerCase())
    );
    if (wordHit) {
      push(entry.word);
      entry.links.forEach(push);
    } else {
      linkHits.forEach(push);
    }
  }
  return out;
}

function showPlaceholder(message) {
  replyDiv.html("");
  const note = createP(message);
  note.class("placeholder");
  note.parent(replyDiv);
}

function showItems(items, priority = []) {
  replyDiv.html("");

  // Wordbook matches first, so a later search prefers words already saved.
  const seen = new Set();
  const fresh = items.filter((item) => {
    const key = item.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const priorityFresh = priority.filter((word) => {
    const key = word.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  if (priorityFresh.length > 0) {
    const heading = createElement("h3", "From your wordbook");
    heading.class("priority-heading");
    heading.parent(replyDiv);
    const list = createElement("ol");
    list.parent(replyDiv);
    for (const item of priorityFresh) {
      addItemRow(list, item);
    }
  }

  const list = createElement("ol");
  list.parent(replyDiv);
  for (const item of fresh) {
    addItemRow(list, item);
  }
}

function addItemRow(list, item) {
  const row = createElement("li");
  row.parent(list);

  const label = createSpan("");
  label.elt.textContent = item;
  label.parent(row);

  const star = createButton(saved.has(item) ? "★" : "☆");
  star.class("star");
  star.attribute("aria-label", "Save " + item);
  star.elt.dataset.item = item;
  star.parent(row);
  star.mousePressed(() => toggleSaved(item));
}

function toggleSaved(item) {
  if (saved.has(item)) {
    removeWord(item);
  } else {
    addWord(item);
  }
  refreshStars();
}

// ---- Wordbook data ----

function cleanWord(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim();
}

function findEntry(word) {
  const key = word.toLowerCase();
  return wordbook.find((entry) => entry.word.toLowerCase() === key);
}

function addWord(word, links = []) {
  const clean = cleanWord(word);
  if (!clean) return null;
  const entry = findEntry(clean);
  if (entry) {
    for (const link of links) addLinkTo(entry, link);
  } else {
    const fresh = { word: clean, links: [] };
    wordbook.push(fresh);
    for (const link of links) addLinkTo(fresh, link);
  }
  saved.add(clean);
  persistWordbook();
  renderWordbook();
  return findEntry(clean);
}

function addLinkTo(entry, link) {
  const clean = cleanWord(link);
  if (!clean) return;
  if (entry.word.toLowerCase() === clean.toLowerCase()) return;
  if (!entry.links.some((item) => item.toLowerCase() === clean.toLowerCase())) {
    entry.links.push(clean);
  }
}

function addLink(word, link) {
  const entry = findEntry(word);
  if (!entry) return;
  addLinkTo(entry, link);
  persistWordbook();
  renderWordbook();
}

function removeWord(word) {
  const key = word.toLowerCase();
  wordbook = wordbook.filter((entry) => entry.word.toLowerCase() !== key);
  saved.delete(word);
  persistWordbook();
  renderWordbook();
}

function removeLink(word, link) {
  const entry = findEntry(word);
  if (!entry) return;
  const key = link.toLowerCase();
  entry.links = entry.links.filter((item) => item.toLowerCase() !== key);
  persistWordbook();
  renderWordbook();
}

function addWordFromField() {
  const value = addWordField.value();
  if (!addWord(value)) return;
  addWordField.value("");
}

function handleImport(file) {
  if (!file || file.subtype !== "json") return;
  try {
    const data = JSON.parse(file.data);
    const entries = Array.isArray(data) ? data : data.wordbook || data.words;
    if (!Array.isArray(entries)) return;
    for (const item of entries) {
      if (typeof item === "string") addWord(item);
      else if (item && typeof item.word === "string") {
        addWord(item.word, Array.isArray(item.links) ? item.links : []);
      }
    }
    persistWordbook();
    renderWordbook();
    refreshStars();
  } catch (error) {
    // Bad file: leave the wordbook untouched.
  }
}

function renderWordbook() {
  wordbookList.html("");
  if (wordbook.length === 0) {
    const empty = createElement("li", "None yet — star an item, or add a word above.");
    empty.class("empty");
    empty.parent(wordbookList);
    return;
  }

  for (const entry of wordbook) {
    const row = createElement("li");
    row.class("wordbook-entry");
    row.parent(wordbookList);

    const head = createDiv();
    head.class("wordbook-head");
    head.parent(row);

    const label = createSpan("");
    label.elt.textContent = entry.word;
    label.class("wordbook-word");
    label.parent(head);
    label.mousePressed(() => {
      promptField.value(entry.word);
      ask();
    });

    const remove = createButton("×");
    remove.class("remove");
    remove.attribute("aria-label", "Remove " + entry.word);
    remove.parent(head);
    remove.mousePressed(() => {
      removeWord(entry.word);
      refreshStars();
    });

    // Linked words (associations): click one to search it.
    const links = createDiv();
    links.class("wordbook-links");
    links.parent(row);
    for (const link of entry.links) {
      const chip = createSpan("");
      chip.class("link-chip");
      chip.parent(links);
      const text = createSpan("");
      text.elt.textContent = link;
      text.parent(chip);
      text.mousePressed(() => {
        promptField.value(link);
        ask();
      });
      const x = createButton("×");
      x.class("link-remove");
      x.attribute("aria-label", "Remove link " + link);
      x.parent(chip);
      x.mousePressed(() => removeLink(entry.word, link));
    }

    // Add a linked word to this entry.
    const linkField = createInput("");
    linkField.attribute("placeholder", "+ linked word");
    linkField.class("link-input");
    linkField.parent(row);
    linkField.elt.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && linkField.value().trim()) {
        addLink(entry.word, linkField.value());
      }
    });
  }
}

function refreshStars() {
  for (const button of document.querySelectorAll("button.star")) {
    button.textContent = saved.has(button.dataset.item) ? "★" : "☆";
  }
}

function loadWordbook() {
  try {
    const stored = JSON.parse(localStorage.getItem(wordbookKey) || "null");
    if (Array.isArray(stored)) {
      return stored
        .map((item) => {
          if (typeof item === "string") return { word: cleanWord(item), links: [] };
          if (item && typeof item.word === "string") {
            return {
              word: cleanWord(item.word),
              links: (Array.isArray(item.links) ? item.links : [])
                .map(cleanWord)
                .filter(Boolean),
            };
          }
          return null;
        })
        .filter((entry) => entry && entry.word);
    }
  } catch (error) {
    // Fall through to the old saved list.
  }
  // Migrate the old plain-word saved list, if that is all there is.
  try {
    const old = JSON.parse(localStorage.getItem(savedKey) || "[]");
    if (Array.isArray(old)) {
      return old
        .filter((word) => typeof word === "string")
        .map((word) => ({ word: cleanWord(word), links: [] }))
        .filter((entry) => entry.word);
    }
  } catch (error) {
    return [];
  }
  return [];
}

function persistWordbook() {
  localStorage.setItem(wordbookKey, JSON.stringify(wordbook));
  // Keep the old key in step, so an older copy of the page still sees the words.
  localStorage.setItem(savedKey, JSON.stringify(wordbook.map((e) => e.word)));
}

function itemsFromText(text) {
  return text
    .split(/\n+/)
    .map((line) =>
      line
        .replace(/^\s*(?:[-*•]|\d+[.)]\s*)/, "")
        .replace(/[.!?;:,"']+$/g, "")
        .trim()
    )
    .filter((line) => line && line.split(/\s+/).length <= 5)
    .slice(0, 20);
}

async function askForText(theme, priority = []) {
  const promptLines = [
    `Theme: ${theme}`,
    "List exactly 20 related visual items for a poster.",
  ];
  if (priority.length > 0) {
    promptLines.push(
      `The user already saved these words in their wordbook — put them first, one per line, then add related items to reach 20: ${priority.join(", ")}.`
    );
  }
  promptLines.push(
    "Rules:",
    "- one item per line",
    "- each item is 1 to 3 words",
    "- objects, materials, symbols, or gestures",
    "- no numbers",
    "- no punctuation",
    "- no sentences",
    "- no intro or closing"
  );
  const prompt = promptLines.join("\n");

  const data = {
    version: modelVersion,
    input: {
      prompt: prompt,
      max_tokens: 220,
      temperature: 0.8,
    },
  };

  const response = await fetch(replicateProxy, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });

  const payload = await response.json();
  if (!response.ok || payload.error) {
    const message = payload.error || payload.detail || "Request failed.";
    throw new Error(
      typeof message === "string" ? message : JSON.stringify(message)
    );
  }

  if (Array.isArray(payload.output)) return payload.output.join("");
  if (typeof payload.output === "string") return payload.output;
  throw new Error("The proxy returned no text.");
}
