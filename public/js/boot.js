(function () {
  var isShare = window.location.hash && window.location.hash.indexOf("#share=") === 0;
  if (isShare) {
    document.documentElement.classList.add("is-share-boot");
    return;
  }
  var hasSession = false;
  try {
    var localRaw = localStorage.getItem("notepad_user_session");
    var sessRaw = !localRaw ? sessionStorage.getItem("notepad_user_session") : null;
    if (sessRaw) {
      var lastActive = Number(localStorage.getItem("notepad_session_last_active") || "0");
      if (lastActive && Date.now() - lastActive > 900000) {
        sessionStorage.removeItem("notepad_user_session");
        sessionStorage.removeItem("notepad_e2ee_jwk");
        localStorage.removeItem("notepad_session_last_active");
        sessRaw = null;
      }
    }
    var raw = localRaw || sessRaw;
    if (raw) {
      var parsed = JSON.parse(raw);
      hasSession = Boolean(parsed && parsed.token && parsed.user);
    }
  } catch (e) {
    hasSession = false;
  }
  var isGuest = localStorage.getItem("notepad_guest_mode") === "true";
  if (!hasSession && !isGuest) {
    document.documentElement.classList.add("is-landing-boot");
  }
})();
