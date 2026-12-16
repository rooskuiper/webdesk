document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("login-form");
  if (!form) return;

  const usernameInput = document.getElementById("username");
  const passwordInput = document.getElementById("password");

  // om veldstatus naar geldig te zetten zodat formulier gesubmit kan worden
  const clearValidity = (field) => field.setCustomValidity("");

  [usernameInput, passwordInput].forEach((field) => {
    field.addEventListener("input", () => clearValidity(field));
    field.addEventListener("change", () => clearValidity(field));
  });

  form.addEventListener("submit", (e) => {
    [usernameInput, passwordInput].forEach(clearValidity);

    const username = usernameInput.value.trim();
    const password = passwordInput.value;

    // check of de velden ingevuld zijn
    if (!username || !password) {
      e.preventDefault();
      if (!username) usernameInput.setCustomValidity("Vul dit veld in.");
      if (!password) passwordInput.setCustomValidity("Vul dit veld in.");
      form.reportValidity();
    }
  });
});
