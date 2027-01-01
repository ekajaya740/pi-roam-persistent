// The objective on the page: its brief, session, budgets and verification in the platform's rows; Save and the run
// controls for an editor.
import { Button, Field, Stack, TextArea } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	InputRow,
	RowHeading,
	RowList,
	TaskAltIcon,
	type ThingViewProps,
	thingPage,
	useAction,
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useState } from "react";
import { ObjectiveKind, ObjectiveView } from "./contract.ts";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	thingPage(self, ObjectiveKind, {
		title: messages.message("kindTitle"),
		icon: TaskAltIcon,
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

/** Test and probe hooks a row carries (`data-*`). */
type Hooks = Readonly<Record<`data-${string}`, string | undefined>>;

/** One line of text: typed in place where editable, shown as a value otherwise. */
function LineField({
	label,
	description,
	value,
	onChange,
	data,
}: {
	readonly label: ReactNode;
	readonly description?: ReactNode;
	readonly value: string;
	readonly onChange?: (value: string) => void;
	readonly data?: Hooks;
}) {
	return onChange === undefined ? (
		<ValueRow data={data} description={description} label={label} value={value === "" ? "—" : value} />
	) : (
		<InputRow data={data} description={description} label={label} onChange={onChange} value={value} />
	);
}

/** One objective: its fields an editor sets, then the run controls. */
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
		<Stack gap="medium">
			{write !== undefined && (
				<Stack direction="row" gap="small" wrap="wrap">
					<Button
						data-objective-start
						hierarchy="primary"
						pending={action.pending}
						semantic="positive"
						onClick={() => action.run((ctx) => write.start(ctx))}
					>
						{t("start")}
					</Button>
					<Button
						data-objective-pause
						hierarchy="secondary"
						pending={action.pending}
						onClick={() => action.run((ctx) => write.pause(ctx))}
					>
						{t("pause")}
					</Button>
					<Button
						data-objective-resume
						hierarchy="secondary"
						pending={action.pending}
						onClick={() => action.run((ctx) => write.resume(ctx))}
					>
						{t("resume")}
					</Button>
					<Button
						data-objective-stop
						hierarchy="secondary"
						pending={action.pending}
						semantic="negative"
						onClick={() => action.run((ctx) => write.stop(ctx))}
					>
						{t("stop")}
					</Button>
					<Button
						data-objective-save
						hierarchy="secondary"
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
				</Stack>
			)}
			<Field.Root>
				<Field.Label>{t("objective")}</Field.Label>
				<TextArea
					data-objective-text
					disabled={disabled}
					onChange={(event) => setObjective(event.target.value)}
					placeholder={t("objectivePlaceholder")}
					rows={4}
					value={objective}
				/>
				<Field.Description>{t("objectiveHint")}</Field.Description>
			</Field.Root>
			<RowList>
				<LineField
					data={{ "data-objective-session": "" }}
					description={t("sessionHint")}
					label={t("session")}
					onChange={disabled ? undefined : setSession}
					value={session}
				/>
			</RowList>
			<RowHeading>{t("budgets")}</RowHeading>
			<RowList>
				<LineField
					data={{ "data-objective-rounds": "" }}
					description={t("maxRoundsHint")}
					label={t("maxRounds")}
					onChange={disabled ? undefined : setMaxRounds}
					value={maxRounds}
				/>
				<LineField
					data={{ "data-objective-minutes": "" }}
					description={t("maxMinutesHint")}
					label={t("maxMinutes")}
					onChange={disabled ? undefined : setMaxMinutes}
					value={maxMinutes}
				/>
			</RowList>
			<RowHeading>{t("verification")}</RowHeading>
			<RowList>
				<LineField
					data={{ "data-objective-verify": "" }}
					description={t("verifyHint")}
					label={t("verify")}
					onChange={disabled ? undefined : setVerify}
					value={verify}
				/>
				<LineField
					data={{ "data-objective-cwd": "" }}
					description={t("cwdHint")}
					label={t("cwd")}
					onChange={disabled ? undefined : setCwd}
					value={cwd}
				/>
			</RowList>
			<ErrorLine text={action.error} />
		</Stack>
	);
}
