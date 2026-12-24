import { Check, ChevronRight, Clock, Layers, MessageSquare, ShieldCheck, AtSign, Bell } from 'lucide-react-native';
import { Fragment } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { QuickDecision } from '@/components/QuickDecision';
import type { NotificationsWebProps } from '@/components/NotificationsWeb';
import { Btn, Card, Chip, Meta, Tx, Up } from '@/components/web/ui';
import { shortAgo } from '@/lib/format';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';

import { pick } from '@/theme/scheme';
const ICON: Record<string, typeof Bell> = { Review: ShieldCheck, Mention: AtSign, Comment: MessageSquare, Reply: MessageSquare, Message: MessageSquare, Application: Clock, Update: Layers, Shipped: Check, Team: Check, Sprint: Clock, Milestone: Check, Task: Check, Vouch: Check };
const ACTION: Record<string, string> = { Review: 'Review contribution', Mention: 'Open it', Comment: 'Open it', Reply: 'Read reply', Message: 'Open conversation', Application: 'View application', Update: 'Read update', Shipped: 'Open project', Team: 'Open project', Sprint: 'Open workspace', Milestone: 'Open workspace', Task: 'Open task', Vouch: 'Open profile' };
const TABS: { key: NotificationsWebProps['filter']; label: string }[] = [{ key: 'all', label: 'All' }, { key: 'unread', label: 'Unread' }, { key: 'team', label: 'Messages' }, { key: 'applications', label: 'Application updates' }, { key: 'projects', label: 'Project updates' }];

/** Notifications, web design: tabs, icon rows with a clear action and a mono time, and the push note. Real notifications and deep links. */
export function NotificationsWeb({ items, unread, filter, setFilter, onMarkAll, onOpen, describeFor, kindOf, loading, error }: NotificationsWebProps) {
  return (
    <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 32, paddingTop: 32, paddingHorizontal: 40, paddingBottom: 48, maxWidth: 1272 }}>
        <View style={{ flex: 1, minWidth: 0, gap: 20 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
            <Tx s={22} w={600} lh={1.3}>Notifications</Tx>
            <Pressable onPress={onMarkAll} disabled={unread === 0} accessibilityRole="button" accessibilityLabel="Mark all as read"><Tx s={13} w={500} tone={unread ? 'ink' : 'ink3'}>Mark all as read</Tx></Pressable>
          </View>
          {error}
          <View style={{ flexDirection: 'row', gap: 24, borderBottomWidth: 1, borderBottomColor: colors.line }}>
            {TABS.map((t) => (
              <Pressable key={t.key} onPress={() => setFilter(t.key)} accessibilityRole="link" style={{ height: 36, paddingHorizontal: 4, flexDirection: 'row', alignItems: 'center', gap: 6, borderBottomWidth: 2, borderBottomColor: filter === t.key ? colors.ink : 'transparent', marginBottom: -1 }}>
                <Tx s={13.5} w={filter === t.key ? 500 : 400} tone={filter === t.key ? 'ink' : 'ink3'}>{t.label}</Tx>
                {t.key === 'unread' && unread ? <Meta>{unread}</Meta> : null}
              </Pressable>
            ))}
          </View>
          {loading ? <Tx s={13} tone="ink3">Loading…</Tx> : items.length === 0 ? (
            <Card pad={24}><Tx s={15} w={500}>You’re all caught up</Tx><Tx s={13} tone="ink3">New applicants, replies and project updates show up here.</Tx></Card>
          ) : (
            <Card style={{ overflow: 'hidden' }}>
              {items.map((n, i) => {
                const d = describeFor(n); const kind = kindOf(n); const Icon = ICON[kind] ?? Bell; const isNew = !n.readAt;
                return (
                  <Fragment key={n.id}>
                  <Pressable onPress={() => onOpen(n, d.href)} accessibilityRole="link" accessibilityLabel={d.title}
                    style={(st) => ({ flexDirection: 'row', gap: 12, padding: 16, borderTopWidth: i ? 1 : 0, borderTopColor: colors.line, backgroundColor: (st as { hovered?: boolean }).hovered ? pick('#FCFBF8', '#232220') : isNew ? pick('#FDFCF9', '#201F1D') : 'transparent' })}>
                    <View style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: WEB_EXTRA.sunken, alignItems: 'center', justifyContent: 'center' }}><Icon size={15} color={colors.mute} /></View>
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <Tx s={14} w={isNew ? 500 : 400}>{d.title}</Tx>
                      {d.body ? <Tx s={13} tone="ink3" numberOfLines={2}>{d.body}</Tx> : null}
                      {d.href ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 4 }}><Tx s={13} w={500}>{ACTION[kind] ?? 'Open'}</Tx><ChevronRight size={13} color={colors.ink} /></View> : null}
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 6 }}><Meta>{shortAgo(n.createdAt)} ago</Meta>{isNew ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors.ink }} /> : null}</View>
                  </Pressable>
                  <QuickDecision n={n} />
                  </Fragment>
                );
              })}
            </Card>
          )}
        </View>
        <View style={{ width: 340 }}>
          <Card pad={16} gap={8}>
            <Up>Push</Up>
            <Tx s={14} w={500}>Push isn’t available in browsers yet</Tx>
            <Tx s={13} tone="ink3" lh={1.5}>Mentions, application decisions and messages reach your phone through the Assembly app. They always appear here too.</Tx>
            <View style={{ flexDirection: 'row' }}><Chip tone="setup">Phones only</Chip></View>
          </Card>
        </View>
      </View>
    </ScrollView>
  );
}
void Btn;
