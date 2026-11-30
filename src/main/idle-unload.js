// Whether the chat model's memory is due to be freed: a time was chosen, a model is loaded, and it has sat unused that long.
export function idleDue({ minutes, last, now, ready }) {
  return Boolean(ready) && Number(minutes) > 0 && now - last >= minutes * 60_000;
}
