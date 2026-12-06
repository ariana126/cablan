import { AppQcDashboardVisit } from '../../core/qc/qc-executions-gateway';
import { qcTime } from '../../core/qc/qc-time';

/** One visit placed on its inspector's track: `position` runs 0 (range start) to 1 (range end). */
export interface VisitMark {
  readonly visit: AppQcDashboardVisit;
  readonly position: number;
  /** «{inspector}، {equipment}، {Tehran time}» — the mark's accessible name and tooltip. */
  readonly label: string;
}

export interface VisitTrack {
  readonly performedById: string;
  readonly performedByName: string;
  readonly marks: readonly VisitMark[];
}

export interface AxisTick {
  readonly position: number;
  readonly label: string;
}

const positionIn = (from: number, span: number, at: string): number =>
  span <= 0 ? 0 : Math.min(1, Math.max(0, (new Date(at).getTime() - from) / span));

/**
 * The visit-time distribution of the inspectors tab (issue #145): a track per inspector, in the
 * order given (the API's, last visit first), and a mark per visit of theirs at its place across
 * the applied range — so who worked when, and how evenly, reads at a glance.
 */
export function visitTracks(
  inspectors: readonly { readonly performedById: string; readonly performedByName: string }[],
  visits: readonly AppQcDashboardVisit[],
  from: string,
  to: string,
): readonly VisitTrack[] {
  const start = new Date(from).getTime();
  const span = new Date(to).getTime() - start;
  return inspectors.map(({ performedById, performedByName }) => ({
    performedById,
    performedByName,
    marks: visits
      .filter((visit) => visit.performedById === performedById)
      .map((visit) => ({
        visit,
        position: positionIn(start, span, visit.performedAt),
        label: `${performedByName}، ${visit.equipmentName}، ${qcTime(visit.performedAt)}`,
      })),
  }));
}

/** The time axis under the tracks: the range's start, its thirds and its end, on Tehran's clock. */
export function axisTicks(from: string, to: string): readonly AxisTick[] {
  const start = new Date(from).getTime();
  const span = new Date(to).getTime() - start;
  return [0, 1 / 3, 2 / 3, 1].map((position) => ({
    position,
    label: qcTime(new Date(start + span * position).toISOString()),
  }));
}
