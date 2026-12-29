// The plugin's texts people read: its kind's and view's titles, its ticks' labels, and its buttons.
import { persistentPlugin } from "./plugin.ts";

export const messages = persistentPlugin.messages({
	en: {
		kindTitle: "Objective",
		view: "Objective",
		tickRead: "Read",
		tickWrite: "Edit",
		save: "Save",
		start: "Start",
		pause: "Pause",
		resume: "Resume",
		stop: "Stop",
		objective: "Objective",
		session: "Session",
		maxRounds: "Max rounds (0 = 10)",
		maxMinutes: "Max minutes (0 = 30)",
		verify: "Verification command (empty = none)",
		cwd: "Verification directory",
	},
	de: {
		kindTitle: "Ziel",
		view: "Ziel",
		tickRead: "Lesen",
		tickWrite: "Bearbeiten",
		save: "Speichern",
		start: "Starten",
		pause: "Pausieren",
		resume: "Fortsetzen",
		stop: "Beenden",
		objective: "Ziel",
		session: "Sitzung",
		maxRounds: "Max. Runden (0 = 10)",
		maxMinutes: "Max. Minuten (0 = 30)",
		verify: "Prüfbefehl (leer = keiner)",
		cwd: "Prüfverzeichnis",
	},
});
