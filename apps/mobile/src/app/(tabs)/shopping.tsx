import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { tr } from '@/i18n';
import { confirmDestructive } from '@/lib/confirm';

import { CheckCircle, Chips, SectionTitle } from '@/components/controls';
import { Icon } from '@/components/icons';
import { usePlus } from '@/components/plus-bits';
import { ShoppingSheet, type PhotoChange, type SheetEdit } from '@/components/shopping-sheet';
import { memberName, tick } from '@/components/task-row';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Columns, EmptyState, ErrorText, Field, Hint, ListGroup, ListRow, TabScreen, useElevation } from '@/components/ui';
import { Spacing, TouchTarget } from '@/constants/theme';
import { useLive } from '@/hooks/use-live';
import { MEAL_COLUMNS, type Meal } from '@/lib/meals';
import { useSignedUrls } from '@/hooks/use-signed-urls';
import { useTheme } from '@/hooks/use-theme';
import { readCache, writeCache } from '@/lib/cache';
import { friendlyError } from '@/lib/errors';
import { isNetworkError } from '@/lib/outbox';
import { setPlusHandler } from '@/lib/plus-button';
import { supabase, type ShoppingItem, type ShoppingList } from '@/lib/supabase';
import { isoDate } from '@/lib/tasks';
import { deliveryLabel, forgetItem, groupByStore, groupClaim, linkHost, linkItem, pastStore, rememberItems, splitItems, splitNew, splitStore, storeOptions, suggestItems, withoutLast, type PastItem } from '@/lib/shopping';
import { removeReceipt, uploadReceipt } from '@/lib/upload';
import { useHousehold } from '@/providers/household';

export default function Shopping() {
  const theme = useTheme();
  const elevation = useElevation();
  const { household, members, me } = useHousehold();
  const [text, setText] = useState('');
  const [newList, setNewList] = useState<string | null>(null);
  const [current, setCurrent] = useState<string>('main');
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const today = isoDate(new Date());
  // Nutzertest R9 E35: Abhaken im Laden ohne Netz. Sofort durchstreichen, merken und nachschicken.
  const [local, setLocal] = useState<Record<string, string | null>>({});
  const [offline, setOffline] = useState(false);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const plus = usePlus();
  // K6: nach dem Einkauf den Betrag in die Haushaltskasse
  const [askAmount, setAskAmount] = useState(false);
  // spec 34: angetippter Eintrag zum Bearbeiten
  const [editing, setEditing] = useState<ShoppingItem | null>(null);
  const kasse = !!household?.enabled_modules.includes('savings') && !!me?.user_id;
  const mealDay = isoDate(new Date());
  const todayMeal = useLive<Meal>('meals', MEAL_COLUMNS, (q) => q.eq('day', mealDay).limit(1), [mealDay]);
  const lists = useLive<ShoppingList>('shopping_lists', 'id, household_id, name, created_at', (q) => q.order('created_at'));
  const list = useLive<ShoppingItem>('shopping_items', 'id, household_id, list_id, title, note, photo_path, online, link, claimed_by, store, delivery_on, checked_at, checked_by, created_at', (q) =>
    q.order('created_at', { ascending: true }),
  );

  // Plus-Knopf: hier direkt ins Eingabefeld
  useFocusEffect(
    useCallback(() => {
      setPlusHandler('/shopping', () => input.current?.focus());
      return () => setPlusHandler('/shopping', null);
    }, []),
  );

  // Hauptliste und «Online» (gratis, spec 34) plus weitere Listen (Plus, P3)
  const online = current === 'online';
  const listId = !lists.rows.some((l) => l.id === current) ? null : current;
  const items = list.rows.filter((i) => (i.list_id ?? null) === listId && (listId ? true : !!i.online === online)).map((i) => (i.id in local ? { ...i, checked_at: local[i.id] } : i));
  const open = items.filter((i) => !i.checked_at);
  const done = items.filter((i) => i.checked_at);
  const photos = useSignedUrls(editing?.photo_path ? [editing.photo_path] : []);
  const extraList = lists.rows.find((l) => l.id === listId);

  // Nutzertest R16 W4: frühere Artikel beim Tippen vorschlagen. Nur auf diesem Gerät gemerkt, beim Abmelden weg.
  const pastCache = household ? `shopping-past:${household.id}` : null;
  const past = useMemo(
    () => (pastCache ? rememberItems(readCache<PastItem[]>(pastCache) ?? [], list.rows.filter((r) => pastCache.endsWith(r.household_id))) : []),
    [pastCache, list.rows],
  );
  useEffect(() => {
    if (pastCache && past.length) writeCache(pastCache, past);
  }, [pastCache, past]);
  // Läden (R16 W3) nur auf der Hauptliste «Im Laden»
  const inShop = !online && !listId;
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const stores = storeOptions(past.map((p) => p.store), timeZone, [tr('Apotheke'), tr('Baumarkt')]);
  const groups = inShop ? groupByStore(open) : [{ store: null, items: open }];
  const typed = inShop ? splitStore(text, stores) : { store: null, text };
  const suggestions = suggestItems(typed.text, past, open, online);

  async function createList() {
    if (!household || !newList?.trim()) return;
    setError(null);
    const { data, error } = await supabase
      .from('shopping_lists')
      .insert({ household_id: household.id, name: newList.trim() })
      .select('id')
      .single();
    if (error) return setError(friendlyError(error));
    setNewList(null);
    lists.reload();
    setCurrent((data as { id: string }).id);
  }

  function removeList(l: ShoppingList) {
    confirmDestructive(tr('Liste löschen?'), tr('«{0}» mit allen Einträgen wird gelöscht.', l.name), tr('Löschen'), async () => {
          await supabase.from('shopping_lists').delete().eq('id', l.id);
          setCurrent('main');
          lists.reload();
        },);
  }

  async function add() {
    if (!household) return;
    const linked = linkItem(text);
    if (linked) return addLink(linked);
    const titles = splitItems(typed.text);
    if (titles.length === 0) return;
    if (listId && !plus.active) return setError(tr('Für weitere Listen braucht ihr Haushalt Plus. Die Hauptliste bleibt gratis.'));
    setText('');
    setError(null);
    setAskAmount(false);
    const { add: fresh, dup } = splitNew(titles, open);
    setNote(dup.length ? tr('Steht schon drauf: {0}', dup.join(', ')) : null);
    if (fresh.length === 0) return;
    const { error } = await supabase
      .from('shopping_items')
      .insert(fresh.map((title) => ({ household_id: household.id, list_id: listId, online, title, store: inShop ? (typed.store ?? pastStore(past, title)) : null, created_by: me?.id })));
    if (error) setError(friendlyError(error));
    list.reload();
  }

  /** Vorschlag angetippt: gleich auf die Liste, mit der Notiz vom letzten Mal. Davor Getipptes bleibt stehen. */
  async function addPast(item: PastItem) {
    if (!household) return;
    if (listId && !plus.active) return setError(tr('Für weitere Listen braucht ihr Haushalt Plus. Die Hauptliste bleibt gratis.'));
    const before = text;
    const rest = withoutLast(typed.text);
    setText(typed.store && rest ? `${typed.store}: ${rest}` : rest);
    setError(null);
    setNote(null);
    setAskAmount(false);
    input.current?.focus();
    const { error } = await supabase
      .from('shopping_items')
      .insert({ household_id: household.id, list_id: listId, online, title: item.title, note: item.note, store: inShop ? (typed.store ?? item.store ?? null) : null, created_by: me?.id });
    if (error) {
      setText(before);
      return setError(friendlyError(error));
    }
    list.reload();
  }

  /** Ein eingefügter Shop-Link gehört immer zu «Online», egal wo man ihn einfügt. */
  async function addLink(linked: { title: string; link: string }) {
    if (!household) return;
    setNote(null);
    setError(null);
    const { error } = await supabase
      .from('shopping_items')
      .insert({ household_id: household.id, list_id: null, online: true, ...linked, created_by: me?.id });
    if (error) return setError(friendlyError(error));
    setText('');
    setCurrent('online');
    list.reload();
  }

  async function send(id: string, checkedAt: string | null) {
    const { error } = await supabase
      .from('shopping_items')
      .update(checkedAt ? { checked_at: checkedAt, checked_by: me?.id } : { checked_at: null, checked_by: null })
      .eq('id', id);
    return error;
  }

  async function toggle(item: ShoppingItem) {
    if (!item.checked_at) tick();
    if (!item.checked_at && kasse && open.length === 1 && open[0].id === item.id) setAskAmount(true);
    const next = item.checked_at ? null : new Date().toISOString();
    setLocal((l) => ({ ...l, [item.id]: next }));
    const error = await send(item.id, next);
    if (error && isNetworkError(error)) return setOffline(true);
    if (error) setError(friendlyError(error));
    await list.reload();
    setLocal(({ [item.id]: _, ...rest }) => rest);
  }

  // Wieder Netz: Gemerktes nachschicken
  useEffect(() => {
    if (!offline || typeof window === 'undefined' || !window.addEventListener) return;
    const retry = async () => {
      for (const [id, at] of Object.entries(local)) {
        const error = await send(id, at);
        if (error && isNetworkError(error)) return;
      }
      setOffline(false);
      await list.reload();
      setLocal({});
    };
    window.addEventListener('online', retry);
    const t = setInterval(retry, 15_000);
    return () => {
      window.removeEventListener('online', retry);
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offline, local]);

  async function saveEdit(item: ShoppingItem, edit: SheetEdit, photo: PhotoChange) {
    let path = item.photo_path;
    if (photo !== undefined) {
      path = null;
      if (photo) {
        const up = await uploadReceipt(item.household_id, photo, 'einkauf').catch((error) => ({ error, path: null }));
        if (up.error) return friendlyError(up.error);
        path = up.path;
      }
    }
    const { error } = await supabase
      .from('shopping_items')
      .update(photo === undefined ? edit : { ...edit, photo_path: path })
      .eq('id', item.id);
    if (error) {
      if (photo && path) await removeReceipt(path);
      return friendlyError(error);
    }
    if (photo !== undefined && item.photo_path) await removeReceipt(item.photo_path);
    await list.reload();
    return null;
  }

  async function removeItem(item: ShoppingItem) {
    if (pastCache) writeCache(pastCache, forgetItem(readCache<PastItem[]>(pastCache) ?? [], item));
    const { error } = await supabase.from('shopping_items').delete().eq('id', item.id);
    if (error) return friendlyError(error);
    if (item.photo_path) await removeReceipt(item.photo_path);
    await list.reload();
    return null;
  }

  async function clearDone() {
    if (kasse && open.length === 0) setAskAmount(true);
    // W1: Bestelltes, das noch unterwegs ist, bleibt bis zum Liefertag (sonst fehlt es in «Woche»)
    const gone = done.filter((i) => !(i.delivery_on && i.delivery_on >= today));
    if (gone.length < done.length) setNote(tr('Was noch unterwegs ist, bleibt bis zum Liefertag stehen.'));
    if (!gone.length) return;
    const { error } = await supabase
      .from('shopping_items')
      .delete()
      .in(
        'id',
        gone.map((i) => i.id),
      );
    if (error) return setError(friendlyError(error));
    await Promise.all(gone.map((i) => (i.photo_path ? removeReceipt(i.photo_path) : null)));
    list.reload();
  }

  const addBox = (
    <View style={{ gap: Spacing.two }}>
      <View style={[styles.addRow, { backgroundColor: theme.backgroundElement, borderColor: theme.border }, elevation]}>
        <TextInput
          ref={input}
          value={text}
          onChangeText={setText}
          placeholder={online ? tr('Produkt oder Shop-Link …') : tr('Milch, Brot, Äpfel …')}
          placeholderTextColor={theme.textSecondary}
          returnKeyType="done"
          onSubmitEditing={add}
          submitBehavior="submit"
          accessibilityLabel={tr('Hinzufügen')}
          style={[styles.addInput, { color: theme.text }]}
        />
        <Pressable
          onPress={add}
          disabled={!text.trim()}
          accessibilityRole="button"
          accessibilityLabel={tr('Auf die Liste')}
          style={[styles.addButton, { backgroundColor: theme.accentFill, opacity: text.trim() ? 1 : 0.4 }]}>
          <Icon name="plus" size={24} color={theme.onAccent} strokeWidth={2.6} />
        </Pressable>
      </View>
      {suggestions.length ? (
        <View style={styles.suggestions}>
          {suggestions.map((s) => (
            <Pressable
              key={s.title}
              onPress={() => addPast(s)}
              accessibilityRole="button"
              accessibilityLabel={tr('{0} auf die Liste', s.title)}
              style={[styles.suggestion, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
              <Icon name="plus" size={16} color={theme.accent} strokeWidth={2.6} />
              <ThemedText type="small" numberOfLines={1} style={{ flexShrink: 1 }}>
                {s.note ? `${s.title} · ${s.note}` : s.title}
              </ThemedText>
            </Pressable>
          ))}
        </View>
      ) : null}
      {note ? <Hint>{note}</Hint> : suggestions.length ? null : <Hint>{online ? tr('Link aus dem Shop einfügen, dann öffnet ihn jede Person mit einem Tipp.') : inShop && groups[0]?.store ? tr('Tipp: «{0}: Milch, Brot» kommt gleich zum richtigen Laden.', storeOptions([], timeZone)[0]) : household?.household_type === 'single' ? tr('Mehrere Dinge mit Komma trennen.') : tr('Mehrere Dinge mit Komma trennen. Alle sehen die Liste sofort.')}</Hint>}
      <ErrorText>{error}</ErrorText>
      {offline ? <Hint>{tr('Kein Netz. Abgehakt bleibt abgehakt und wird nachgeschickt, sobald du wieder Netz hast.')}</Hint> : null}
    </View>
  );

  // Nutzertest R16 E59: nur solange nichts mehr offen ist, auch wenn jemand anderes etwas einträgt
  const amountCard = askAmount && open.length === 0 ? (
    <Card>
      <ThemedText style={{ fontWeight: 700 }}>{tr('Einkauf erledigt. Betrag erfassen?')}</ThemedText>
      <Hint>{tr('Dann ist er gleich in der Haushaltskasse und richtig aufgeteilt.')}</Hint>
      <View style={{ flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' }}>
        <Button
          title={tr('Betrag erfassen')}
          onPress={() => {
            setAskAmount(false);
            router.push({ pathname: '/kasse/expense', params: online ? { title: tr('Online-Einkauf') } : { category: 'groceries', title: tr('Einkauf') } });
          }}
        />
        <Button title={tr('Nein danke')} variant="ghost" onPress={() => setAskAmount(false)} />
      </View>
    </Card>
  ) : null;

  // R16 W2: «Ich hole es», damit nicht zwei dasselbe kaufen
  const claimedBy = (i: ShoppingItem) => {
    const name = memberName(members, i.claimed_by);
    if (!name) return null;
    if (i.claimed_by === me?.id) return `🙋 ${i.online ? tr('Du bestellst es') : tr('Du holst es')}`;
    return `🙋 ${i.online ? tr('{0} bestellt es', name) : tr('{0} holt es', name)}`;
  };

  // Nachtest 30.12.: auch offene Online-Einträge zeigen, wann sie kommen
  const openLine = (i: ShoppingItem) => {
    const when = i.online && i.delivery_on && i.delivery_on >= isoDate(new Date()) ? `📦 ${tr('kommt {0}', deliveryLabel(i.delivery_on, isoDate(new Date())))}` : null;
    return [claimedBy(i), when].filter(Boolean).join(' · ') || null;
  };

  // R16 W10: einen ganzen Laden auf einmal übernehmen
  async function claimGroup(claim: { items: ShoppingItem[]; claimed_by: string | null }) {
    setError(null);
    const { error } = await supabase
      .from('shopping_items')
      .update({ claimed_by: claim.claimed_by })
      .in('id', claim.items.map((i) => i.id));
    if (error) setError(friendlyError(error));
    list.reload();
  }

  const storeHead = (store: string, inStore: ShoppingItem[]) => {
    const claim = me && members.length > 1 ? groupClaim(inStore, me.id) : null;
    const go = claim?.claimed_by ? tr('Ich gehe hin') : tr('Doch nicht');
    return (
      <View style={styles.storeHead}>
        <ThemedText type="smallBold" themeColor="textSecondary" numberOfLines={1} style={{ flex: 1 }}>{`${store} (${inStore.length})`}</ThemedText>
        {claim ? (
          <Pressable onPress={() => claimGroup(claim)} accessibilityRole="button" accessibilityLabel={`${store}: ${go}`} style={styles.storeGo}>
            <ThemedText type="smallBold" style={{ color: theme.accent }}>{go}</ThemedText>
          </Pressable>
        ) : null}
      </View>
    );
  };

  const openList = (
    <View style={{ gap: Spacing.two }}>
      {amountCard}
      <SectionTitle>{online ? tr('Noch zu bestellen ({0})', open.length) : tr('Noch zu kaufen ({0})', open.length)}</SectionTitle>
      {open.length === 0 && !list.loading ? (
        <EmptyState tint="shopping" icon="cart" title={online ? tr('Nichts zu bestellen') : tr('Alles eingekauft')} />
      ) : (
        groups.map((g) => (
          <View key={g.store ?? ''}>
            {g.store ? storeHead(g.store, g.items) : null}
            <ListGroup title={!g.store && groups.length > 1 ? tr('Egal wo ({0})', g.items.length) : undefined}>
              {g.items.map((i) => (
                <Item key={i.id} item={i} onToggle={toggle} onEdit={setEditing} by={openLine(i)} />
              ))}
            </ListGroup>
          </View>
        ))
      )}
    </View>
  );

  const checkedBy = (i: ShoppingItem) => {
    const name = memberName(members, i.checked_by);
    if (!name || !online) return name;
    // W1: mit Liefertag
    const when = i.delivery_on && i.delivery_on >= today ? ` · ${tr('kommt {0}', deliveryLabel(i.delivery_on, today))}` : '';
    return `📦 ${tr('bestellt von {0}', name)}${when}`;
  };

  const basket =
    done.length > 0 ? (
      <View style={{ gap: Spacing.two }}>
        <SectionTitle>{online ? tr('Bestellt ({0})', done.length) : tr('Im Korb ({0})', done.length)}</SectionTitle>
        <ListGroup>
          {done.map((i) => (
            <Item key={i.id} item={i} onToggle={toggle} onEdit={setEditing} by={checkedBy(i)} />
          ))}
        </ListGroup>
        <Button title={online ? tr('Bestelltes entfernen') : tr('Gekauftes entfernen')} variant="secondary" icon="trash" onPress={clearDone} />
      </View>
    ) : null;

  const listTools = (
    <View style={{ gap: Spacing.two }}>
      {newList === null ? (
        <ListGroup title={tr('Listen')}>
          {/* Testkunden Runde 23: Menüplan, Zutaten mit einem Tipp auf die Liste */}
          <ListRow
            emoji="🍽️"
            title={tr('Menüplan der Woche')}
            hint={todayMeal.rows[0] ? tr('Heute: {0}', todayMeal.rows[0].title) : tr('Gerichte planen, Zutaten mit einem Tipp hierher')}
            onPress={() => router.push('/menu')}
          />
          <ListRow icon="list" title={tr('Weitere Liste')} hint={tr('z. B. Baumarkt oder Apotheke')} onPress={plus.withPlus(() => setNewList(''))} />
          {extraList ? (
            <ListRow icon="trash" tone="danger" title={tr('«{0}» löschen', extraList.name)} onPress={() => removeList(extraList)} />
          ) : null}
        </ListGroup>
      ) : (
        <Card>
          <Field
            label={tr('Name der Liste')}
            value={newList}
            onChangeText={setNewList}
            placeholder={tr('z. B. Baumarkt')}
            maxLength={40}
            autoFocus
            onSubmitEditing={createList}
          />
          <Button title={tr('Liste anlegen')} onPress={createList} disabled={!newList.trim()} />
          <Button title={tr('Abbrechen')} variant="ghost" onPress={() => setNewList(null)} />
        </Card>
      )}
    </View>
  );

  return (
    <TabScreen
      title={tr('Einkauf')}
      subtitle={open.length ? tr('{0} {1} auf der Liste', open.length, open.length === 1 ? tr('Sache') : tr('Sachen')) : undefined}>
      <Chips
        scroll
        options={[
          { key: 'main', label: tr('Im Laden') },
          { key: 'online', label: tr('Online') },
          ...lists.rows.map((l) => ({ key: l.id, label: l.name })),
        ]}
        value={listId ?? (online ? 'online' : 'main')}
        onChange={(k) => {
          setCurrent(k);
          setNote(null);
          setAskAmount(false);
        }}
      />
      <Columns>
        <View style={{ gap: Spacing.three }}>
          {addBox}
          {openList}
        </View>
        <View style={{ gap: Spacing.three }}>
          {basket}
          {listTools}
        </View>
      </Columns>
      {editing ? (
        <ShoppingSheet
          key={editing.id}
          item={editing}
          stores={stores}
          me={members.length > 1 ? me?.id : undefined}
          claimed={claimedBy(editing)}
          photoUrl={photos[editing.photo_path ?? '']}
          onClose={() => setEditing(null)}
          onSave={(edit, photo) => saveEdit(editing, edit, photo)}
          onDelete={() => removeItem(editing)}
        />
      ) : null}
    </TabScreen>
  );
}

/** ⓘ neben dem Produkt: ausgefüllt, sobald Infos hinterlegt sind, sonst nur ein blasser Rand. */
function InfoMark({ filled }: { filled: boolean }) {
  const theme = useTheme();
  return (
    <View style={[styles.info, { borderColor: filled ? theme.accent : theme.textMuted, backgroundColor: filled ? theme.accentFill : 'transparent' }]}>
      <Icon name="info" size={20} color={filled ? theme.onAccent : theme.textMuted} strokeWidth={2.6} />
    </View>
  );
}

/** Kreis hakt ab, Text und ⓘ öffnen die Karte mit den Infos (zum Ansehen und Bearbeiten). */
function Item({
  item,
  onToggle,
  onEdit,
  by,
}: {
  item: ShoppingItem;
  onToggle: (i: ShoppingItem) => void;
  onEdit: (i: ShoppingItem) => void;
  by?: string | null;
}) {
  const host = item.link ? linkHost(item.link) : null;
  const sub = [host === item.title ? null : host, item.note].filter(Boolean).join(' · ');
  return (
    <View style={styles.item}>
      <CheckCircle checked={!!item.checked_at} onPress={() => onToggle(item)} label={item.title} />
      <Pressable
        onPress={() => onEdit(item)}
        style={styles.itemText}
        accessibilityRole="button"
        accessibilityLabel={tr('Infos zu {0}', item.title)}>
        <View style={{ flex: 1 }}>
          <ThemedText style={item.checked_at && !item.online ? { textDecorationLine: 'line-through', opacity: 0.5 } : { fontWeight: 600 }}>
            {item.title}
          </ThemedText>
          {sub ? (
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
              {sub}
            </ThemedText>
          ) : null}
          {by ? <Hint>{by}</Hint> : null}
        </View>
        <InfoMark filled={!!item.note || !!item.photo_path || !!item.link} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    borderWidth: 1,
    paddingLeft: Spacing.three,
    paddingRight: 6,
    minHeight: 60,
  },
  addInput: { flex: 1, minWidth: 0, width: '100%', fontSize: 17, paddingVertical: 12, minHeight: TouchTarget },
  addButton: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  storeHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: TouchTarget, paddingHorizontal: Spacing.one },
  storeGo: { minHeight: TouchTarget, justifyContent: 'center', paddingHorizontal: Spacing.two },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  suggestion: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%', minHeight: TouchTarget, borderRadius: 22, borderWidth: 1, paddingHorizontal: Spacing.three },
  item: { flexDirection: 'row', alignItems: 'center', paddingLeft: Spacing.one, minHeight: 56 },
  info: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  itemText: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 52, paddingVertical: Spacing.one, paddingRight: Spacing.three, paddingLeft: Spacing.one },
});
