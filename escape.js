// Turns text written by members into plain text before it goes into innerHTML,
// so nobody can slip HTML or scripts into a post, a message or a name.
// Not for use inside inline handlers (onclick="..."): use addEventListener there.
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
