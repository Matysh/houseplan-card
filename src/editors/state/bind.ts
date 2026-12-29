interface StatefulElement extends HTMLElement {
  requestUpdate(name?: PropertyKey, oldValue?: unknown): void;
}

/**
 * Exposes the fields of an editor's state class on the card element, so the
 * editor adds and changes its own fields without touching the card.
 * A reactive field keeps the contract of a Lit state property.
 */
export function bindEditorState<State extends object>(element: { readonly prototype: object },
  State: new () => State, reactive: ReadonlyArray<keyof State>): void {
  const states = new WeakMap<object, State>();
  const stateOf = (card: object): State => {
    let state = states.get(card);
    if (!state) states.set(card, state = new State());
    return state;
  };
  const redraws = new Set<keyof State>(reactive);
  for (const name of Object.keys(new State()) as Array<keyof State>) {
    Object.defineProperty(element.prototype, name, {
      configurable: true, enumerable: true,
      get(this: object) { return stateOf(this)[name]; },
      set(this: StatefulElement, value: State[typeof name]) {
        const state = stateOf(this);
        const before = state[name];
        state[name] = value;
        if (redraws.has(name)) this.requestUpdate(name, before);
      },
    });
  }
}
