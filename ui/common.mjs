export const $ = id => document.getElementById(id)
export function label(id, icon, text = '') {
  $(id).replaceChildren(lucide.createElement(lucide.icons[icon]), text)
}

let toastTimer
export function notify(message) {
  clearTimeout(toastTimer)
  $('toast').textContent = message
  $('toast').hidden = false
  toastTimer = setTimeout(() => { $('toast').hidden = true }, 6500)
}

export function problem(error) {
  console.error(error)
  notify((error.message || String(error)).replace(/^Error invoking remote method '[^']+': Error: /,''))
}

$('busy').oncancel = e => e.preventDefault()
export async function during(message, fn) {
  $('message').textContent = message
  $('busy').showModal()
  try { await fn() } catch (error) { problem(error) } finally { $('busy').close() }
}
