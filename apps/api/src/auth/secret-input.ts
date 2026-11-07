type SecretState = { value: string; overflow: number; invalid?: boolean };
type Key = { name?: string; ctrl?: boolean; meta?: boolean };

// Track excess and invalid controls so input is never silently changed before hashing.
export function updateSecretInput(state: SecretState, text: string | undefined, key: Key): SecretState {
  let { value, overflow } = state;
  let invalid = state.invalid ?? false;
  if (key.name === 'backspace') {
    if (overflow > 0) overflow--;
    else { const chars = Array.from(value); chars.pop(); value = chars.join(''); }
    return { value, overflow, invalid };
  }
  if (key.ctrl || key.meta || ['left','right','up','down','delete','home','end','pageup','pagedown','insert','escape','tab'].includes(key.name ?? '')) return { value, overflow, invalid: true };
  for (const char of text ?? '') {
    if (/[\p{Cc}\p{Cs}\p{Cf}\p{M}\p{Emoji_Modifier}\p{Regional_Indicator}]/u.test(char)) { invalid = true; continue; }
    if (overflow || value.length + char.length > 128) overflow++;
    else value += char;
  }
  return { value, overflow, invalid };
}
