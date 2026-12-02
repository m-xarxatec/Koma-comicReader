// Ver u ocultar la contraseña del login (/entrar). El botón llega `hidden` (sin JS no se ve) y aquí se enseña.
// Nombre fijo «Mostrar contraseña»; el estado lo da aria-pressed. Al enviar, el campo vuelve a type=password
// para que el navegador y los gestores lo traten como contraseña. Nunca se guarda ni se registra el valor.

interface PasswordInput {
  type: string;
  selectionStart: number | null;
  selectionEnd: number | null;
  setSelectionRange: (start: number, end: number) => void;
}

interface PressedButton {
  setAttribute: (name: string, value: string) => void;
}

export function setPasswordVisible(input: PasswordInput, button: PressedButton, visible: boolean): void {
  const { selectionStart, selectionEnd } = input;
  input.type = visible ? 'text' : 'password';
  // Cambiar type puede mover el cursor: se deja donde estaba (el valor no cambia).
  if (selectionStart !== null && selectionEnd !== null) input.setSelectionRange(selectionStart, selectionEnd);
  button.setAttribute('aria-pressed', String(visible));
}

export function bindPasswordToggle(form: HTMLFormElement): void {
  for (const button of form.querySelectorAll<HTMLButtonElement>('.password-toggle__button')) {
    const input = document.getElementById(button.getAttribute('aria-controls') ?? '');
    if (!(input instanceof HTMLInputElement) || !form.contains(input)) continue;
    button.addEventListener('click', () => {
      setPasswordVisible(input, button, input.type === 'password');
      input.focus();
    });
    // En captura: antes del envío de bindForm.
    form.addEventListener('submit', () => setPasswordVisible(input, button, false), { capture: true });
    button.hidden = false;
  }
}
