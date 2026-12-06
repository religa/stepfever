import { usePreferences } from "../stores/preferencesStore";
import { useAppStore } from "../stores/appStore";
import type { InputMapping } from "../stores/preferencesStore";

type Direction = "left" | "down" | "up" | "right";

export class DancePadMenuController {
  private active = true;
  private frame = 0;
  private held = new Map<string, number>();
  private locked = new Set<string>();
  private lastPadIndex: number | null = null;

  constructor() {
    this.frame = requestAnimationFrame(this.poll);
  }

  private getPlayerOnePad(): Gamepad | null {
    const pads = navigator.getGamepads();
    const config = useAppStore.getState().multiplayerConfig;
    const assigned = config?.gamepadAssignments?.[0];

    if (assigned !== null && assigned !== undefined) {
      return pads[assigned] ?? null;
    }

    // Before player setup, use the first connected controller.
    return Array.from(pads).find(
      (pad): pad is Gamepad => pad !== null
    ) ?? null;
  }

  private pressed(
    pad: Gamepad,
    mapping: InputMapping | undefined
  ): boolean {
    if (!mapping) return false;

    if (mapping.type === "button") {
      return pad.buttons[mapping.index]?.pressed ?? false;
    }

    return (
      (pad.axes[mapping.index] ?? 0) *
        mapping.direction >
      0.5
    );
  }

  private emit(key: string): void {
    window.dispatchEvent(
      new KeyboardEvent("keydown", {
        key,
        bubbles: true,
        composed: true,
      })
    );
  }

  private poll = (time: number): void => {
    if (!this.active) return;

    this.frame = requestAnimationFrame(this.poll);

    // During gameplay, allow menu input only when the pause overlay is visible.
    const inGameplay =
	window.location.pathname === "/single/game" ||
	window.location.pathname === "/multi/game";

    if (inGameplay && !document.querySelector(".pause-overlay")) {
	this.held.clear();
	this.locked.clear();
	return;
    }

    const pad = this.getPlayerOnePad();
    if (!pad) {
      this.held.clear();
      this.locked.clear();
      this.lastPadIndex = null;
      return;
    }

    if (pad.index !== this.lastPadIndex) {
      this.held.clear();
      this.locked.clear();
      this.lastPadIndex = pad.index;
    }

    // Don't navigate while typing into an input.
    const focused = document.activeElement;
    if (
      focused instanceof HTMLInputElement ||
      focused instanceof HTMLTextAreaElement
    ) {
      return;
    }

    const config = usePreferences.getState().gamepadConfig;
    if (!config) return;

    const directions: [Direction, string][] = [
      ["up", "ArrowUp"],
      ["down", "ArrowDown"],
      ["left", "ArrowLeft"],
      ["right", "ArrowRight"],
    ];

    for (const [direction, key] of directions) {
      this.handle(
        key,
        this.pressed(pad, config[direction]),
        time,
        true
      );
    }

    // Konami RU054: A=B1, B=B2, Plus=B9, Minus=B7.
    const confirm =
      this.pressed(pad, config.select) ||
      (pad.buttons[1]?.pressed ?? false);

    const back =
      this.pressed(pad, config.menu) ||
      (pad.buttons[2]?.pressed ?? false);

    this.handle("Enter", confirm, time, false);

    // Gameplay already handles Minus/Escape through GamepadHandler.
    // Avoid dispatching a second Escape that immediately resumes the game.
    if (!inGameplay) {
	this.handle("Escape", back, time, false);
    } else {
	this.held.delete("Escape");
	this.locked.delete("Escape");
    }
  };

  private handle(
    key: string,
    pressed: boolean,
    time: number,
    repeat: boolean
  ): void {
    if (!pressed) {
      this.held.delete(key);
      this.locked.delete(key);
      return;
    }

    if (!this.held.has(key)) {
      this.held.set(key, time);
      this.locked.add(key);
      this.emit(key);
      return;
    }

    if (!repeat) return;

    const next = this.held.get(key)!;
    const delay = this.locked.has(key) ? 350 : 110;

    if (time - next >= delay) {
      this.held.set(key, time);
      this.locked.delete(key);
      this.emit(key);
    }
  }

  destroy(): void {
    this.active = false;
    cancelAnimationFrame(this.frame);
    this.held.clear();
    this.locked.clear();
  }
}
