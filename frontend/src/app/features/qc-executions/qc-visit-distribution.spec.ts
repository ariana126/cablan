import { describe, expect, it } from 'vitest';

import { DASHBOARD, visit } from './testing/qc-dashboard';
import { axisTicks, visitTracks } from './qc-visit-distribution';

describe('visitTracks', () => {
  const from = '2026-09-23T00:00:00.000Z';
  const to = '2026-09-23T10:00:00.000Z';

  it('gives each inspector a track, in the order given, with a mark per own visit across the range', () => {
    const tracks = visitTracks(
      [
        { performedById: 'u1', performedByName: 'نیکروش' },
        { performedById: 'u2', performedByName: 'رحیمی' },
      ],
      [
        visit({ visitId: 's2', performedAt: '2026-09-23T05:00:00.000Z' }),
        visit({ visitId: 's1', performedAt: from }),
        visit({ visitId: 's3', performedById: 'u2', performedAt: to }),
      ],
      from,
      to,
    );

    expect(
      tracks.map((track) => [
        track.performedByName,
        track.marks.map((mark) => [mark.visit.visitId, mark.position]),
      ]),
    ).toEqual([
      [
        'نیکروش',
        [
          ['s2', 0.5],
          ['s1', 0],
        ],
      ],
      ['رحیمی', [['s3', 1]]],
    ]);
  });

  it('labels each mark with its inspector, equipment and Tehran time', () => {
    const [track] = visitTracks(
      DASHBOARD.inspectors,
      DASHBOARD.visits,
      DASHBOARD.from,
      DASHBOARD.to,
    );

    expect(track.marks[0].label).toBe('نیکروش، اکسترودر 1، ۱۴۰۵/۰۷/۰۱ ۱۰:۳۰');
  });

  it('keeps a mark inside the track even for a range of no length', () => {
    const [track] = visitTracks(
      [{ performedById: 'u1', performedByName: 'نیکروش' }],
      [visit({ performedAt: from })],
      from,
      from,
    );

    expect(track.marks[0].position).toBe(0);
  });
});

describe('axisTicks', () => {
  it('divides the range into thirds, as Tehran times', () => {
    expect(axisTicks('2026-09-22T20:30:00.000Z', '2026-09-23T20:30:00.000Z')).toEqual([
      { position: 0, label: '۱۴۰۵/۰۷/۰۱ ۰۰:۰۰' },
      { position: 1 / 3, label: '۱۴۰۵/۰۷/۰۱ ۰۸:۰۰' },
      { position: 2 / 3, label: '۱۴۰۵/۰۷/۰۱ ۱۶:۰۰' },
      { position: 1, label: '۱۴۰۵/۰۷/۰۲ ۰۰:۰۰' },
    ]);
  });
});
