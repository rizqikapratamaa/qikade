import { request } from "./api.js";

const form = document.getElementById("login-form");
const error = document.getElementById("login-error");
const button = form.querySelector("button");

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
      location.href = "/";
      return;
    }
    const body = await res.json().catch(() => ({}));
    if (res.status === 429) {
      error.textContent = body.retryAfter ? `Too many attempts. Try again in ${body.retryAfter}s.` : "Too many attempts. Wait a minute and try again.";
    } else if (res.status === 401) {
      error.textContent = "Wrong username or password.";
    } else {
      error.textContent = `Login failed (${res.status}).`;
    }
  } catch {
    error.textContent = "Network error. Are you online?";
  } finally {
    button.disabled = false;
  }
});
