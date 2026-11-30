import { request } from "./api.js";
import { applyDocumentPrefs } from "./settings.js";
import { sounds } from "./sounds.js";
import "./zoom-guard.js";

applyDocumentPrefs();

const form = document.getElementById("login-form");
const error = document.getElementById("login-error");
const button = form.querySelector("button");
const scene = document.querySelector(".scene");

/** Stop the animated scene for good: no animation keeps running after sign-in. */
function stopScene() {
  scene.classList.add("is-stopped");
  setTimeout(() => scene.remove(), 450);
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  error.textContent = "";
  button.disabled = true;
  try {
    const res = await request("/api/auth/login", {
      method: "POST",
      json: { username: form.username.value.trim(), password: form.password.value },
      redirectOn401: false,
    });
    if (res.ok) {
      stopScene();
      button.classList.add("is-on");
      sounds.login();
      document.querySelector(".login-card").classList.add("is-leaving");
      setTimeout(() => location.assign("/"), 220);
      return;
    }
    const body = await res.json().catch(() => ({}));
    if (res.status === 429) {
      error.textContent = body.retryAfter ? `Too many attempts. Try again in ${body.retryAfter}s.` : "Too many attempts. Wait a minute and try again.";
    } else if (res.status === 401) {
      error.textContent = "Wrong username or password.";
    } else {
      error.textContent = `Sign-in failed (${res.status}).`;
    }
  } catch {
    error.textContent = "Network error. Are you online?";
  }
  button.disabled = false;
});
