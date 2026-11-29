// SEC-05.3: makes search text safe to use inside a regular expression.
// Every character that has a special meaning in a regular expression is escaped,
// so the text is matched literally (for example "a.*" only matches the characters a . *).
function escapeRegex(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\\/-]/g, '\\$&');
}

// Builds a case-insensitive "contains" search for already length-limited text
function containsText(text) {
  return new RegExp(escapeRegex(text), 'i');
}

module.exports = { escapeRegex, containsText };
