document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("register-form");
  if (!form) return;

  const usernameInput = document.getElementById("username");
  const passwordInput = document.getElementById("password");
  const confirmPasswordInput = document.getElementById("confirm-password");

  const clearValidity = (field) => field.setCustomValidity("");

  [usernameInput, passwordInput, confirmPasswordInput].forEach((field) => {
    field.addEventListener("input", () => clearValidity(field));
    field.addEventListener("change", () => clearValidity(field));
  });

  form.addEventListener("submit", (e) => {
    [usernameInput, passwordInput, confirmPasswordInput].forEach(clearValidity);

    const username = usernameInput.value.trim();
    const password = passwordInput.value;
    const confirmPassword = confirmPasswordInput.value;

    if (!username || !password || !confirmPassword) {
      e.preventDefault();
      if (!username) usernameInput.setCustomValidity("Vul dit veld in.");
      if (!password) passwordInput.setCustomValidity("Vul dit veld in.");
      if (!confirmPassword) confirmPasswordInput.setCustomValidity("Vul dit veld in.");
      form.reportValidity();
      return;
    }

    if (password !== confirmPassword) {
      e.preventDefault();
      confirmPasswordInput.setCustomValidity("De wachtwoorden komen niet overeen.");
      form.reportValidity();
    }
  });
});
