import { Confetti } from "@/components/confetti";
import { Toast } from "@/components/controls";
import { tr } from "@/i18n";
import type { useComplete } from "@/hooks/use-complete";
import { useHousehold } from "@/providers/household";

/**
 * Meldung nach Abhaken oder Löschen: "Rückgängig" und (L2) "Zusammen gemacht".
 * Bei zwei Erwachsenen ein Knopf "Zusammen gemacht", sonst je ein Knopf pro Person (höchstens drei).
 */
export function TaskToast({
  actions,
}: {
  actions: ReturnType<typeof useComplete>;
}) {
  const { members, me } = useHousehold();
  const { toast, undo, hide, together } = actions;
  // Runde 19 W7 / Runde 20 E65: Mithelfer sind alle anderen im Haushalt, auch Kinder (für ihren Stern);
  // bei gemeinsamen Ämtli kommen die Beteiligten zuerst
  const team = toast?.team ?? [];
  const isKid = (m: { user_id: string | null; is_adult?: boolean | null }) => !m.user_id && !m.is_adult;
  const pool = members
    .filter((m) => m.id !== me?.id)
    .sort((a, b) => Number(team.includes(b.id)) - Number(team.includes(a.id)));
  const partners = toast?.sharable
    ? pool.filter((m) => !toast.helped?.includes(m.id)).slice(0, 3)
    : [];
  const extra =
    pool.length === 1 && partners.length === 1
      ? [
          {
            label: tr("Zusammen gemacht"),
            onPress: () => together(partners[0].id, partners[0].display_name, isKid(partners[0])),
          },
        ]
      : partners.map((p) => ({
          label: tr("Mit {0}", p.display_name),
          onPress: () => together(p.id, p.display_name, isKid(p)),
        }));
  // Konfetti nur beim Abhaken (nicht bei Löschen, Auslassen oder Fehlern)
  const done =
    toast?.completionId && !toast.deleted ? toast.completionId : null;
  return (
    <>
      <Confetti burst={done} />
      <Toast
        message={toast?.message ?? null}
        action={
          toast?.completionId || toast?.deleted ? tr("Rückgängig") : undefined
        }
        onAction={undo}
        onHide={hide}
        extra={extra}
      lift
      />
    </>
  );
}
