// The objective on the page: its fields for a reader; Save and the run controls for an editor.
import { Button, Stack, Text } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
	AddIcon,
	ErrorLine,
	type ThingViewProps,
	thingPage,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { ObjectiveKind, ObjectiveView } from "./contract.ts";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	thingPage(self, ObjectiveKind, {
		title: messages.message("kindTitle"),
		icon: AddIcon,
		views: [
			{
				id: ObjectiveView,
				title: messages.message("view"),
				area: "main",
				component: ObjectiveScreen,
				read: ["objective", "session", "maxRounds", "maxMinutes", "verify", "cwd"],
			},
		],
	});
	self.contribute(Translations, messages.translations);
});

/** One objective: the fields an editor sets, and the four run controls. */
function ObjectiveScreen({
	held,
}: ThingViewProps<typeof ObjectiveKind, ["objective", "session", "maxRounds", "maxMinutes", "verify", "cwd"]>) {
	const data = held.data;
	const write = held.can.write;
	const action = useAction(held);
	const { t } = useMessages(messages);
	const [objective, setObjective] = useState(data.objective);
	const [session, setSession] = useState(data.session);
	const [maxRounds, setMaxRounds] = useState(String(data.maxRounds));
	const [maxMinutes, setMaxMinutes] = useState(String(data.maxMinutes));
	const [verify, setVerify] = useState(data.verify);
	const [cwd, setCwd] = useState(data.cwd);
	const disabled = write === undefined;
	return (
		<Stack gap="small">
			<label>
				<Text>{t("objective")}</Text>
				<textarea
					data-objective-text
					value={objective}
					disabled={disabled}
					onChange={(event) => setObjective(event.target.value)}
				/>
			</label>
			<label>
				<Text>{t("session")}</Text>
				<input
					data-objective-session
					value={session}
					disabled={disabled}
					onChange={(event) => setSession(event.target.value)}
				/>
			</label>
			<label>
				<Text>{t("maxRounds")}</Text>
				<input
					data-objective-rounds
					type="number"
					min={0}
					value={maxRounds}
					disabled={disabled}
					onChange={(event) => setMaxRounds(event.target.value)}
				/>
			</label>
			<label>
				<Text>{t("maxMinutes")}</Text>
				<input
					data-objective-minutes
					type="number"
					min={0}
					value={maxMinutes}
					disabled={disabled}
					onChange={(event) => setMaxMinutes(event.target.value)}
				/>
			</label>
			<label>
				<Text>{t("verify")}</Text>
				<input
					data-objective-verify
					value={verify}
					disabled={disabled}
					onChange={(event) => setVerify(event.target.value)}
				/>
			</label>
			<label>
				<Text>{t("cwd")}</Text>
				<input
					data-objective-cwd
					value={cwd}
					disabled={disabled}
					onChange={(event) => setCwd(event.target.value)}
				/>
			</label>
			{write !== undefined && (
				<>
					<Button
						data-objective-save
						pending={action.pending}
						onClick={() =>
							action.run((ctx) =>
								write.configure(
									{
										objective,
										session,
										maxRounds: Number(maxRounds) || 0,
										maxMinutes: Number(maxMinutes) || 0,
										verify,
										cwd,
									},
									ctx,
								),
							)
						}
					>
						{t("save")}
					</Button>
					<Button
						data-objective-start
						pending={action.pending}
						onClick={() => action.run((ctx) => write.start(ctx))}
					>
						{t("start")}
					</Button>
					<Button
						data-objective-pause
						pending={action.pending}
						onClick={() => action.run((ctx) => write.pause(ctx))}
					>
						{t("pause")}
					</Button>
					<Button
						data-objective-resume
						pending={action.pending}
						onClick={() => action.run((ctx) => write.resume(ctx))}
					>
						{t("resume")}
					</Button>
					<Button
						data-objective-stop
						pending={action.pending}
						onClick={() => action.run((ctx) => write.stop(ctx))}
					>
						{t("stop")}
					</Button>
				</>
			)}
			<ErrorLine text={action.error} />
		</Stack>
	);
}
