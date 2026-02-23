console.log("Extension content script loaded.");

const cssEscape = (s) => (window.CSS && CSS.escape ? CSS.escape(s) : s.replace(/"/g, '\\"'));

function setValue(el, value) {
  if (!el) return;
  el.focus?.();
  el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

async function setLocationAutocomplete(value) {
  const input = document.querySelector('[name="location"]');
  if (!input) return;

  // Clear and focus
  input.value = "";
  input.focus();
  input.click();

  // Simulate typing character by character (helps trigger Google Places)
  for (const char of value) {
    input.value += char;
    input.dispatchEvent(new InputEvent("input", { bubbles: true, data: char }));
    await new Promise(r => setTimeout(r, 50));
  }

  // Wait for Google Places autocomplete dropdown
  await new Promise(r => setTimeout(r, 1200));

  // Google Places creates .pac-container at document body level
  const pacItem = document.querySelector('.pac-container .pac-item');
  
  if (pacItem) {
    // Simulate mousedown + mouseup (Google Places listens to these, not click)
    pacItem.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    await new Promise(r => setTimeout(r, 50));
    pacItem.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    console.log("Location selected from Google Places autocomplete");
    return true;
  }

  // Fallback: keyboard navigation
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", keyCode: 40, bubbles: true }));
  await new Promise(r => setTimeout(r, 150));
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", keyCode: 13, bubbles: true }));
  console.log("Location: attempted keyboard selection");
  
  return false;
}

function isHCaptchaPresent() {
  return !!document.querySelector('iframe[src*="hcaptcha.com"]');
}

function waitForHCaptchaAndSubmit() {
  const observer = new MutationObserver(() => {
    const captchaIframe = document.querySelector('iframe[src*="hcaptcha.com"]');

    // If iframe exists, user is solving it
    if (captchaIframe) {
      console.log("hCaptcha active...");
      return;
    }

    // If iframe disappears AFTER being present, submit
    const hiddenSubmit = document.getElementById("hcaptchaSubmitBtn");
    if (hiddenSubmit && !captchaIframe) {
      observer.disconnect();
      hiddenSubmit.click();
      console.log("Final submit triggered after hCaptcha.");
    }
  });

  observer.observe(document.body, { childList: true, subtree: true });
}




function safeSubmit() {
  const submitBtn = document.querySelector('#btn-submit');

  if (!submitBtn) {
    console.log("Submit button not found.");
    return;
  }

  submitBtn.scrollIntoView({ behavior: "smooth", block: "center" });

  setTimeout(() => {
    submitBtn.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    submitBtn.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    submitBtn.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    console.log("Lever submit button clicked.");

    // Always start watching for hCaptcha AFTER click
    waitForHCaptchaAndSubmit();

  }, 1000);
}

async function uploadResume() {
    const fileInput = document.querySelector('input[type="file"]');
  
    if (!fileInput) {
      console.log("Resume input not found.");
      return;
    }
  
    const resumeUrl = chrome.runtime.getURL("resume.pdf");
  
    const response = await fetch(resumeUrl);
    const blob = await response.blob();
  
    const file = new File([blob], "resume.pdf", {
      type: "application/pdf"
    });
  
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(file);
  
    fileInput.files = dataTransfer.files;
  
    fileInput.dispatchEvent(new Event("change", { bubbles: true }));
  
    console.log("Resume uploaded.");
  }
  
  


function clickRadioByNameAndValue(name, value) {
    const radios = document.querySelectorAll(
      `input[type="radio"][name="${cssEscape(name)}"]`
    );
  
    const target = (value || "").trim().toLowerCase();
  
    for (const radio of radios) {
      const label =
        radio.closest("label") ||
        document.querySelector(`label[for="${radio.id}"]`);
  
      const labelText = label?.textContent?.trim().toLowerCase();
  
      if (!labelText) continue;
  
      if (labelText === target) {
        radio.click();
        return true;
      }
    }
  
    return false;
  }

function setSelectByTextOrValue(selectEl, answer) {
  const a = (answer || "").trim().toLowerCase();
  const opts = [...selectEl.options];

  // Lever often uses value == text, but we support both.
  const match = opts.find(o => (o.value || "").trim().toLowerCase() === a)
            || opts.find(o => (o.textContent || "").trim().toLowerCase() === a);

  if (match) {
    selectEl.value = match.value;
    selectEl.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }
  return false;
}

function getLeverTemplates() {
  const hiddenInputs = [...document.querySelectorAll('input[name*="[baseTemplate]"]')];
  return hiddenInputs.map(input => {
    try { return JSON.parse(input.value); } catch { return null; }
  }).filter(Boolean);
}

function buildQuestionsFromTemplates() {
  const templates = getLeverTemplates();
  const questions = [];

  templates.forEach(t => {
    t.fields.forEach((field, idx) => {
      const fieldId = `cards[${t.id}][field${idx}]`;
      questions.push({
        fieldId,                       // IMPORTANT: this equals DOM name=""
        type: field.type,              // dropdown / textarea / multiple-choice
        text: field.text,
        required: !!field.required,
        options: (field.options || []).map(o => o.text) // send option TEXTS
      });
    });
  });

  return questions;
}

async function requestTailoredData(extra = {}) {
  const questions = buildQuestionsFromTemplates();
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(
      {
        type: "TAILOR_REQUEST",
        jobUrl: window.location.href,
        questions,
        ...extra
      },
      resolve
    );
  });
}

function fillAnswerMap(answerMap) {
    
  for (const fieldId in answerMap) {
    const answer = answerMap[fieldId];
    if (answer == null) continue;

    // FIRST: radios
    const anyRadio = document.querySelector(`input[type="radio"][name="${cssEscape(fieldId)}"]`);
    if (anyRadio) {
      clickRadioByNameAndValue(fieldId, String(answer));
      continue;
    }

    // select
    const sel = document.querySelector(`select[name="${cssEscape(fieldId)}"]`);
    if (sel) {
      setSelectByTextOrValue(sel, String(answer));
      continue;
    }

    // textarea/input
    const ta = document.querySelector(`textarea[name="${cssEscape(fieldId)}"]`);
    if (ta) {
      setValue(ta, String(answer));
      continue;
    }

    const inp = document.querySelector(`input[name="${cssEscape(fieldId)}"]`);
    if (inp) {
      setValue(inp, String(answer));
      continue;
    }
  }
}

function getMissingRequiredFields() {
  const missing = [];

  // required selects/textareas
  document.querySelectorAll("select[required], textarea[required]").forEach(el => {
    if (!el.value || el.value.trim() === "") {
      const name = el.getAttribute("name");
      if (name) missing.push(name);
    }
  });

  // required radios (group is missing if none checked in that group)
  const requiredRadios = [...document.querySelectorAll('input[type="radio"][required]')];
  const names = [...new Set(requiredRadios.map(r => r.name))];
  names.forEach(name => {
    const checked = document.querySelector(`input[type="radio"][name="${cssEscape(name)}"]:checked`);
    if (!checked) missing.push(name);
  });

  return [...new Set(missing)];
}

async function fillForm() {
  // 1) get initial answers
  const data = await requestTailoredData();

  // basic fields
  window.__AI_AGENT_DATA = data;

  setValue(document.querySelector('[name="name"]'), data?.profile?.name || "");
  setValue(document.querySelector('[name="email"]'), data?.profile?.email || "");
  setValue(document.querySelector('[name="phone"]'), data?.profile?.phone || "");
  async function fillLocation(value) {
    const input = document.querySelector('[name="location"]');
    if (!input) return;
  
    input.focus();
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  
    await new Promise(r => setTimeout(r, 800));
  
    const suggestion = document.querySelector('.select2-results__option, .pac-item');
  
    if (suggestion) {
      suggestion.click();
      console.log("Location selected from dropdown.");
    } else {
      console.log("Location dropdown not found.");
    }
  }
  await fillLocation(data?.profile?.location || "New York, NY");

  // custom fields
  fillAnswerMap(data?.customAnswers || {});

  // consent checkbox (optional)
  const consent = document.querySelector('input[name="consent[marketing]"][type="checkbox"]');
  if (consent && !consent.checked) consent.click();

  // 2) if still missing required, ask backend AGAIN ONLY for missing fields (no N/A)
  const missing = getMissingRequiredFields();
  if (missing.length) {
    console.log("Missing required fields:", missing);

    const retry = await requestTailoredData({ missingFieldIds: missing });
    fillAnswerMap(retry?.customAnswers || {});
  }



  await uploadResume();

  // Wait 10s for form completion before triggering CAPTCHA
  console.log("Waiting 10s before submit...");
  await new Promise(r => setTimeout(r, 10000));
  
  safeSubmit();

  console.log("Done autofill attempt.");
}

// Run after form exists (Lever sometimes renders late)
function waitForFormAndRun() {
  const form = document.querySelector("#application-form");
  const templatesReady = document.querySelector('input[name*="[baseTemplate]"]');
  if (form && templatesReady) {
    fillForm();
    return;
  }
  const obs = new MutationObserver(() => {
    const f = document.querySelector("#application-form");
    const t = document.querySelector('input[name*="[baseTemplate]"]');
    if (f && t) {
      obs.disconnect();
      fillForm();
    }
  });
  obs.observe(document.documentElement, { childList: true, subtree: true });
}

waitForFormAndRun();