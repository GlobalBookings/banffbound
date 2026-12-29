import React, { useEffect, useState } from 'react';
import { View, Text, Platform, Share, Linking, Alert, ImageBackground } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Button, Chip, Notice, Field, Card, baseNames, s, colors } from './ui';
import { addCalendarDays, banffDate, banffDateTime, type AppState, type Booking } from '../lib/trip';
import {
  pinById,
  placeById,
  stopName,
  stopDirections,
  addStop,
  dayStops,
  changesForDay,
  stopKey,
  pins,
} from '../lib/places';
import {
  lakeDay,
  lakeDefault,
  ticketNames,
  sources,
  checked,
  alternatives,
  reservation,
  type LakeChoice,
} from '../lib/lake';
import { dayCode, appendDay, parseDay, dayOrigin } from '../lib/publicDay';
import { loadDaySnapshot } from '../lib/offline';
import { agenda, dayCards } from '../lib/itinerary';
import { useCatalogue } from '../lib/useCatalogue';
import { filterCommerceItems } from '../lib/commerce';
import { filterMapPoints, lakeTransport, safeMapExternalUrl } from '../lib/map';
import { AffiliateButtons } from './CommerceBrowser';
import type { CommerceSection } from '../data/commerce';

export type Update = (fn: (s: AppState) => AppState) => void;
type Context = { state: AppState; update: Update };
const visit = (url: string) => {
  void Linking.openURL(url).catch(() =>
    Alert.alert('Cannot open this link', 'Check the connection or try again later.'),
  );
};
const share = (message: string) => {
  void Share.share({ message }).catch(() => Alert.alert('Sharing unavailable', message));
};
export const photo = {
  louise: require('../../assets/louise-real.jpg'),
  moraine: require('../../assets/moraine-real.jpg'),
  minnewanka: require('../../assets/minnewanka-real.jpg'),
  town: require('../../assets/banff-real.jpg'),
};
export function StopTools({
  state,
  update,
  id,
  toggle,
  openBooking,
}: { id: string; toggle: (id: string) => void; openBooking?: (b: Booking) => void } & Context) {
  const name = stopName(id),
    pin = pinById.get(id),
    place = placeById.get(id);
  const saved = state.savedPlaceIds.includes(id);
  const directions = stopDirections(id);
  const [info, say] = useState('');
  if (!name) return null;
  const food =
    pin?.category === 'restaurants' || pin?.category === 'cafes' || place?.category === 'food';
  const wrongSeason = place && place.season !== 'all' && place.season !== state.trip.season;
  return (
    <View style={{ gap: 12 }}>
      <View style={s.wrap}>
        <Chip
          label={saved ? 'Saved to your places' : 'Save this place'}
          icon={saved ? 'bookmark' : 'bookmark-outline'}
          selected={saved}
          onPress={() => {
            toggle(id);
            say(saved ? 'Removed from saved places.' : 'Saved on this device.');
          }}
        />
        {directions && (
          <Button
            title="Directions"
            variant="secondary"
            small
            icon="navigate-outline"
            onPress={() => visit(directions)}
          />
        )}
        <Button
          title="Share place"
          small
          variant="ghost"
          icon="share-outline"
          onPress={() =>
            share([name, pin?.address, directions || place?.guideUrl].filter(Boolean).join('\n'))
          }
        />
      </View>
      {wrongSeason ? (
        <Notice>
          Check the season before adding this stop. You can change seasons in trip settings.
        </Notice>
      ) : (
        <>
          <Text style={s.h3}>
            {food
              ? 'Add a meal to your trip'
              : place?.plannerActivityId
                ? 'Add an outing to your trip'
                : 'Add a supporting stop'}
          </Text>
          <View style={s.wrap}>
            {state.trip.days.map((_, i) => {
              const added = dayStops(state, i).some((x) => x.id === id);
              return (
                <Chip
                  key={i}
                  label={'Day ' + (i + 1) + (added ? ' · added' : '')}
                  selected={added}
                  onPress={() => {
                    if (added) {
                      say('Already included on day ' + (i + 1) + '.');
                      return;
                    }
                    const next = addStop(state, i, id);
                    if (next === state) {
                      say('This day is full. Remove a supporting stop first.');
                      return;
                    }
                    update((prev) => addStop(prev, i, id));
                    say(name + ' added to day ' + (i + 1) + '.');
                  }}
                />
              );
            })}
          </View>
        </>
      )}
      {!!info && (
        <Text style={s.link} accessibilityLiveRegion="polite">
          {info}
        </Text>
      )}
      {openBooking && (
        <Button
          title={food ? 'Plan a meal time' : 'Plan a time or transfer'}
          small
          variant="secondary"
          onPress={() => {
            const i = state.trip.days.findIndex((_, i) => dayStops(state, i).some((x) => x.id === id));
            openBooking({
              id: '',
              kind: food ? 'meal' : 'transfer',
              title: name,
              date: addCalendarDays(state.startDate, Math.max(i, 0)),
              time: '',
              notes: '',
              markedBooked: false,
            });
          }}
        />
      )}
    </View>
  );
}
export function DayPicker({
  state,
  day,
  choose,
}: {
  state: AppState;
  day: number;
  choose: (i: number) => void;
}) {
  return (
    <View style={s.wrap}>
      {state.trip.days.map((_, i) => (
        <Chip
          key={i}
          label={'Day ' + (i + 1) + ' · ' + addCalendarDays(state.startDate, i).slice(5)}
          selected={day === i}
          onPress={() => choose(i)}
        />
      ))}
    </View>
  );
}
type LakeResult = ReturnType<typeof lakeDay>;
function Diagram({ plan }: { plan: LakeResult }) {
  return (
    <Card style={{ gap: 9, backgroundColor: colors.pale }}>
      <Text style={s.eyebrow}>ROUTE SKETCH · OFFLINE</Text>
      {plan.route.map((name, i) => (
        <View key={i} style={s.row}>
          <Text style={{ fontSize: 20, color: colors.green }}>
            {i === 0 ? '●' : i === plan.route.length - 1 ? '↩' : '↓'}
          </Text>
          <Text style={[s.h3, { flex: 1 }]}>{name}</Text>
        </View>
      ))}
      <Text style={s.body}>BanffBound diagram · schematic only. Follow posted signs for boarding.</Text>
    </Card>
  );
}
function Route({ plan }: { plan: LakeResult }) {
  return (
    <>
      {plan.warnings.map((message) => (
        <Notice key={message} icon="warning-outline">
          {message}
        </Notice>
      ))}
      <Diagram plan={plan} />
      {[
        ['Meet here', plan.meet],
        ['Getting there', plan.start],
        ['Ticket and transfer', plan.transfer],
        ['Between lakes', plan.connector],
        ['Getting home', plan.back],
        ['Access', plan.access],
        ['Children', plan.family],
        ['Costs', plan.costs],
        ['Plan B', plan.alternative],
      ].map(([title, detail]) =>
        detail ? (
          <View key={title} style={{ gap: 4 }}>
            <Text style={s.h3}>{title}</Text>
            <Text style={s.body}>{detail}</Text>
          </View>
        ) : null,
      )}
    </>
  );
}
export function LakePlanner({
  state,
  update,
  openBooking,
  offer,
  save,
  online,
  busy,
}: Context & {
  openBooking: (b: Booking) => void;
  offer: (url: string) => void;
  save: () => void;
  online: boolean;
  busy: boolean;
}) {
  const c = state.lake;
  const set = (patch: Partial<LakeChoice>) =>
    update((prev) => ({ ...prev, lake: { ...prev.lake, ...patch } }));
  const date = addCalendarDays(state.startDate, c.day),
    today = banffDate();
  const plan = lakeDay(date, state.trip, c, today);
  const { items } = useCatalogue();
  const tours = ['gyg-1328275', 'gyg-1281363', 'gyg-642134']
    .map((id) => items.find((x) => x.id === id))
    .filter((x) => x != null)
    .filter((x) => x.status !== 'reference-only');
  const type = (kind: Booking['kind']) =>
    openBooking({
      id: '',
      kind,
      date: kind === 'reservation' ? reservation.date : date,
      time: kind === 'reservation' ? reservation.time : '',
      title:
        kind === 'reservation' ? reservation.title : kind === 'return' ? 'Lake return' : 'Lake pickup',
      notes: '',
      markedBooked: false,
    });
  return (
    <>
      <Text style={s.eyebrow}>LAKE LOUISE + MORAINE LAKE</Text>
      <Text style={s.h1}>Your lake day</Text>
      <DayPicker state={state} day={c.day} choose={(day) => set({ day })} />
      <Text style={s.h3}>
        {date} · {baseNames[state.trip.base]} ·{' '}
        {state.trip.transport === 'drive' ? 'Driving' : 'Car-free'}
      </Text>
      <Text style={s.body}>
        Use trip settings to change dates, base or transport. Choose your existing ticket here.
      </Text>
      <View style={s.wrap}>
        {(Object.keys(ticketNames) as LakeChoice['ticket'][]).map((k) => (
          <Chip
            key={k}
            label={ticketNames[k]}
            selected={k === c.ticket}
            onPress={() => set({ ticket: k })}
          />
        ))}
      </View>
      <View style={s.wrap}>
        {(['moraine', 'accessible', 'family'] as const).map((k, i) => (
          <Chip
            key={k}
            label={['Include Moraine', 'Step-free access', 'With children'][i]}
            selected={c[k]}
            onPress={() => set({ [k]: !c[k] })}
          />
        ))}
      </View>
      <Text style={s.h2}>
        {c.ticket === 'none' ? 'Check first · ' : ''}
        {ticketNames[plan.choice]}
      </Text>
      <Notice>
        {online ? 'Check before leaving.' : 'Offline · saved guidance only.'} {plan.status} Parks Canada
        and Roam reviewed {checked}.
      </Notice>
      <Text style={s.body}>
        Moraine Lake Road is closed to personal vehicles. The usual lake shuttle windows are mid-May to
        October for Louise and June to October for Moraine. Verify the exact operating dates each year.
      </Text>
      <Route plan={plan} />
      <Text style={s.h3}>Official checks</Text>
      {[
        ['Roam 8X timetable and stops', sources.roam],
        ['Super Pass and connector', sources.super],
        ...(state.trip.base === 'canmore' ? [['Canmore Route 3', sources.connection]] : []),
        ['Parks Canada shuttle access', sources.access],
        ['Pickup and accessibility', sources.checkin],
        ['Check current charges', sources.fees],
        ['Parks Canada reservations', sources.reserve],
      ].map(([title, url]) => (
        <Button
          key={title}
          title={title}
          small
          variant="secondary"
          icon="open-outline"
          onPress={() => visit(url)}
        />
      ))}
      {plan.release && (
        <Card style={{ gap: 10 }}>
          <Text style={s.h3}>15 April 2027 · 8 am Banff time</Text>
          <Text style={s.body}>
            Parks Canada lists this reservation launch for both lakes. Recheck before setting a reminder.
            The reminder prompts another check and never reserves a seat.
          </Text>
          <Button
            title="Recheck release calendar"
            variant="ghost"
            onPress={() => visit(sources.release)}
          />
          <Button title="Plan a reservation reminder" onPress={() => type('reservation')} />
        </Card>
      )}
      <View style={s.wrap}>
        <Button title="Add pickup" small variant="secondary" onPress={() => type('transfer')} />
        <Button title="Add return time" small variant="secondary" onPress={() => type('return')} />
      </View>
      <Button
        title={busy ? 'Saving…' : 'Add lake day and save offline'}
        disabled={busy}
        icon="cloud-download-outline"
        onPress={save}
      />
      {date.slice(5, 7) >= '06' &&
        date.slice(5, 7) <= '10' &&
        c.ticket === 'none' &&
        tours.length > 0 && (
          <>
            <Text style={s.h2}>Prefer a guided day?</Text>
            <Notice>
              Optional commercial tours. BanffBound may earn a commission. Check dates, pickup and
              inclusions directly.
            </Notice>
            {tours.map((t) => (
              <Card key={t.id} style={{ gap: 12 }}>
                <Text style={s.h3}>{t.title}</Text>
                <AffiliateButtons compact links={t.links} status={t.status} onOpenUrl={offer} />
              </Card>
            ))}
          </>
        )}
    </>
  );
}
export function DayPanel({
  state,
  update,
  initial,
  openBooking,
  openLake,
  save,
  busy,
}: Context & {
  initial: number;
  openBooking: (b: Booking) => void;
  openLake: (day: number) => void;
  save: () => void;
  busy: boolean;
}) {
  const [day, setDay] = useState(initial);
  const [choice, setChoice] = useState(0);
  const card = dayCards(state)[day],
    code = dayCode(state, day);
  const [snapshot, show] = useState<ReturnType<typeof dayCards> | null>(null);
  const [missing, unavailable] = useState(false);
  useEffect(() => {
    let active = true;
    show(null);
    unavailable(false);
    if (state.downloadedAt)
      void loadDaySnapshot(state.downloadedAt)
        .then((value) => {
          if (active) {
            show(value);
            unavailable(!value);
          }
        })
        .catch(() => {
          if (active) unavailable(true);
        });
    return () => {
      active = false;
    };
  }, [state.downloadedAt]);
  const [viewSaved, toggleSaved] = useState(false);
  const saved = snapshot?.[day];
  const [notice, tell] = useState('');
  const alt = alternatives[choice];
  const local = state.bookings.filter((b) => b.date === card.date);
  return (
    <>
      <Text style={s.h1}>Take your day offline</Text>
      <DayPicker
        state={state}
        day={day}
        choose={(i) => {
          setDay(i);
          tell('');
        }}
      />
      <Text style={s.eyebrow}>{card.date} · BANFF TIME</Text>
      <Text style={s.h2}>{card.stops.join(' → ') || 'A flexible day'}</Text>
      <Text style={s.body}>
        Your latest edits are on this device.{' '}
        {state.downloadedAt
          ? 'Last offline copy ' +
            banffDate(new Date(state.downloadedAt)) +
            '. Save again after changes.'
          : 'Save a copy before heading out.'}
      </Text>
      {missing && (
        <Notice>
          The previous copy is missing or from an earlier version. Save a fresh pack here. Your current
          trip is unchanged.
        </Notice>
      )}
      {saved && (
        <Button
          title={viewSaved ? 'Hide saved day' : 'View saved day'}
          variant="secondary"
          onPress={() => toggleSaved((v) => !v)}
        />
      )}
      {viewSaved && saved && (
        <Card style={{ gap: 12 }}>
          <Text style={s.eyebrow}>SAVED COPY · {saved.date}</Text>
          <Text style={s.h3}>{saved.stops.join(' → ') || 'Flexible day'}</Text>
          <Notice>
            Saved route for planning only. Check current departures, closures and conditions. Private
            booking notes stay in your current trip.
          </Notice>
          {saved.trip ? <Route plan={saved.trip} /> : <Text style={s.body}>{saved.backup}</Text>}
        </Card>
      )}
      {local.map((b) => (
        <Card key={b.id} style={{ gap: 6 }}>
          <Text style={s.h3}>
            {b.time || 'To confirm'} · {b.title}
          </Text>
          <Text style={s.body}>Private · {b.notes || 'Add your meeting and return details.'}</Text>
          <Button title="Edit private details" small variant="ghost" onPress={() => openBooking(b)} />
        </Card>
      ))}
      <Button
        title="Add a meeting or return"
        variant="secondary"
        onPress={() =>
          openBooking({
            id: '',
            date: card.date,
            kind: 'return',
            title: 'Return journey',
            markedBooked: false,
            notes: '',
            time: '',
          })
        }
      />
      {card.trip ? (
        <>
          <Notice>
            Bundled guide · checked {checked}. {card.trip.status}
          </Notice>
          <Route plan={card.trip} />
          <Button title="Review lake transport" onPress={() => openLake(day)} />
        </>
      ) : (
        <Notice>{card.backup}</Notice>
      )}
      <Button
        title={busy ? 'Saving…' : 'Save offline day pack'}
        disabled={busy}
        icon="cloud-download-outline"
        onPress={save}
      />
      <Text style={s.h2}>Share this day</Text>
      <Text style={s.body}>
        Anyone with the link can view the date and listed stops. Booking details, party, notes, costs and
        GPS stay private.
      </Text>
      {code ? (
        <>
          <Text selectable style={s.link}>
            {code}
          </Text>
          <Button
            title="Share day link"
            variant="secondary"
            icon="share-outline"
            onPress={() => share(dayOrigin + '#' + code)}
          />
        </>
      ) : (
        <Notice>Add a stop to create a link.</Notice>
      )}
      <Text style={s.h2}>Try a different day</Text>
      <View style={s.wrap}>
        {alternatives.map((a, i) => (
          <Chip
            key={i}
            selected={choice === i}
            label={a.name}
            onPress={() => {
              setChoice(i);
              tell('');
            }}
          />
        ))}
      </View>
      <Text style={s.h3}>{alt.stops.map(stopName).join(' → ')}</Text>
      <Text style={s.body}>
        {alt.detail} Existing plans and bookings stay in place. Check for conflicts.
      </Text>
      <Button
        title="Add these stops to this day"
        variant="secondary"
        onPress={() => {
          const next = changesForDay(state, day, alt.stops);
          if (alt.stops.some((id) => !dayStops(next, day).some((s) => s.id === id))) {
            tell('Check the season or free space on this day first.');
            return;
          }
          update(() => next);
          tell('Stops added. Your existing bookings are unchanged.');
        }}
      />
      {!!notice && <Notice>{notice}</Notice>}
      <Button
        title="A spare hour · Banff Audio Walk"
        variant="ghost"
        onPress={() => visit(sources.audio)}
      />
    </>
  );
}
export function ImportDay({
  state,
  update,
  initial,
  done,
}: Context & { initial: string; done: () => void }) {
  const [code, setCode] = useState(initial),
    day = parseDay(code),
    next = appendDay(state, code);
  return (
    <>
      <Text style={s.h1}>A day from a friend</Text>
      <Field label="Paste day code or link" value={code} onChangeText={setCode} />
      {day ? (
        <>
          <Text style={s.h3}>
            {day.date} · {day.names.join(' → ')}
          </Text>
          {next ? (
            <>
              <Notice>
                Add a copy as day {next.trip.days.length} on{' '}
                {addCalendarDays(state.startDate, state.trip.days.length)}. Your existing plans and
                bookings stay unchanged.
              </Notice>
              <Button
                title="Append a private copy"
                onPress={() => {
                  update(() => next);
                  done();
                }}
              />
            </>
          ) : (
            <Notice>
              Check trip season and space. You can preview without adding. Trips hold up to seven days.
            </Notice>
          )}
        </>
      ) : (
        !!code && <Notice>Invalid or outdated day code. Check the complete link.</Notice>
      )}
    </>
  );
}
export function ExploreMatches({
  query,
  select,
  library,
  lakes,
}: {
  query: string;
  select: (id: string) => void;
  library: (s: CommerceSection) => void;
  lakes: () => void;
}) {
  const { items } = useCatalogue();
  if (!query.trim()) return null;
  const matches = filterMapPoints(pins, { query }).filter((p) => !p.relatedPlaceId);
  const list = lakeTransport(query)
    ? matches
        .filter((p, i, all) => all.findIndex((other) => other.name === p.name) === i)
        .sort(
          (a, b) => Number(b.name.includes('Park and Ride')) - Number(a.name.includes('Park and Ride')),
        )
    : matches;
  const sections = (['guides', 'tours', 'stays', 'extras'] as const).map((section) => ({
    section,
    count: filterCommerceItems(items, { section, query }).length,
  }));
  return (
    <View style={{ gap: 9 }}>
      {lakeTransport(query) && (
        <Button title="Official lake shuttles and Roam 8X" icon="bus-outline" onPress={lakes} />
      )}
      {!!list.length && <Text style={s.h3}>On the map · {list.length}</Text>}
      {list.slice(0, 3).map((p) => (
        <Button
          key={p.id}
          title={p.name + ' · ' + baseNames[p.area]}
          small
          variant="secondary"
          onPress={() => select(stopKey(p))}
        />
      ))}
      <View style={s.wrap}>
        {sections
          .filter((x) => x.count)
          .map(({ section, count }) => (
            <Button
              key={section}
              title={count + ' ' + (count === 1 ? section.slice(0, -1) : section)}
              small
              variant="ghost"
              onPress={() => library(section)}
            />
          ))}
      </View>
    </View>
  );
}
export function Today({
  state,
  update,
  settings,
  day,
  lakes,
  book,
  nearby,
  trip,
  conditions,
}: Context & {
  settings: () => void;
  day: (i: number) => void;
  lakes: () => void;
  book: (b: Booking) => void;
  nearby: () => void;
  trip: () => void;
  conditions: React.ReactNode;
}) {
  const [now, setNow] = useState(() => new Date());
  React.useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(id);
  }, []);
  const next = agenda(state, now)[0]?.b;
  const index = Math.max(
    0,
    state.trip.days.findIndex((_, i) => addCalendarDays(state.startDate, i) === banffDate(now)),
  );
  const planned = dayCards(state)[index];
  return (
    <>
      {state.mode === 'new' ? (
        <View style={s.wrap}>
          {(['planning', 'visiting', 'skip'] as const).map((mode, i) => (
            <Chip
              key={mode}
              label={['I’m planning', 'I’m here', 'Skip'][i]}
              onPress={() => {
                update((v) => ({ ...v, mode }));
                if (mode === 'planning') settings();
              }}
            />
          ))}
        </View>
      ) : (
        <View style={s.wrap}>
          <Chip
            label="Planning"
            selected={state.mode === 'planning'}
            onPress={() => {
              update((v) => ({ ...v, mode: 'planning' }));
              settings();
            }}
          />
          <Chip
            label="Visiting"
            selected={state.mode === 'visiting'}
            onPress={() => update((v) => ({ ...v, mode: 'visiting' }))}
          />
        </View>
      )}
      {next && (
        <Card style={{ gap: 9 }}>
          <Text style={s.eyebrow}>
            {next.markedBooked ? 'MARKED BOOKED BY YOU' : 'NEXT CHECK'} · {next.date}
          </Text>
          <Text style={s.h2}>
            {next.time} · {next.title}
          </Text>
          <Text style={s.body}>
            Banff local time · {next.notes || 'Check pickup and return instructions.'}
          </Text>
          <Button title="Check or edit details" variant="secondary" onPress={() => book(next)} />
        </Card>
      )}
      <ImageBackground
        source={planned.trip ? photo.louise : photo.town}
        style={{ overflow: 'hidden', borderRadius: 22 }}
        imageStyle={{ borderRadius: 22, width: '100%', height: '100%' }}
        resizeMode="cover"
      >
        <LinearGradient
          colors={['rgba(11,40,31,.1)', 'rgba(11,40,31,.9)']}
          style={{ padding: 20, borderRadius: 22, gap: 10, minHeight: 214, justifyContent: 'flex-end' }}
        >
          <Text style={[s.eyebrow, { color: 'white' }]}>
            {baseNames[state.trip.base]} · {state.trip.transport === 'drive' ? 'DRIVING' : 'CAR-FREE'} ·{' '}
            {planned.date}
          </Text>
          <Text style={[s.h2, { color: 'white' }]}>{planned.stops.join(' · ') || 'A flexible day'}</Text>
          <Button
            title={'Open day ' + (index + 1) + ' and Plan B'}
            variant="secondary"
            onPress={() => day(index)}
          />
        </LinearGradient>
      </ImageBackground>
      {state.mode === 'visiting' && (
        <Button title="Nearby places and facilities" icon="locate-outline" onPress={nearby} />
      )}
      <Button title="Plan Lake Louise and Moraine Lake" icon="bus-outline" onPress={lakes} />
      <View style={s.wrap}>
        <Button title="Edit my trip" small variant="ghost" onPress={trip} />
        <Button title="Dates and party" small variant="ghost" onPress={settings} />
      </View>
      {conditions}
      <Card style={{ gap: 12 }}>
        <Text style={s.h3}>Keep a free alternative</Text>
        <Text style={s.body}>{planned.backup}</Text>
        <Button title="Preview other days" variant="secondary" onPress={() => day(index)} />
      </Card>
    </>
  );
}
export async function calendarDraft(b: Booking) {
  const start = banffDateTime(b.date, b.time);
  if (!start || Platform.OS === 'web') return;
  try {
    const cal = await import('expo-calendar/legacy');
    await cal.createEventInCalendarAsync({
      title: 'BanffBound · ' + (b.kind || 'trip plan'),
      startDate: start,
      endDate: new Date(+start + 30 * 60000),
    });
  } catch {
    Alert.alert('Calendar unavailable', 'Check your device settings. Your itinerary is unchanged.');
  }
}
