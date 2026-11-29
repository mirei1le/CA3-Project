// Asks for confirmation before submitting any form marked with data-confirm="...".
// This replaces inline onsubmit="..." handlers, which the Content Security Policy blocks (SEC-05.4).
document.addEventListener('submit', function (event) {
  var message = event.target.getAttribute('data-confirm');
  if (message && !window.confirm(message)) {
    event.preventDefault();
  }
});
