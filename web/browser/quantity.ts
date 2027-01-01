// Both the full product page and the drawer use the same server-rendered controls.
export function bindQuantityButtons(container: ParentNode) {
  for (const button of container.querySelectorAll<HTMLButtonElement>('button[data-qty]')) {
    const input = button.parentElement?.querySelector<HTMLInputElement>('input[name="qty"]')
    if (!input) continue
    button.hidden = false
    button.onclick = () => Number(button.dataset.qty) > 0 ? input.stepUp() : input.stepDown()
  }
}
