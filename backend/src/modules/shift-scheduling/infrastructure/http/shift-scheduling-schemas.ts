import { domainErrorSchema } from '@framework/infrastructure';

// The OpenAPI shapes of the module's read models and problems.

const ID = { type: 'string', example: '550e8400-e29b-41d4-a716-446655440000' };
const JALALI_DATE = {
  type: 'string',
  example: '1405/10/16',
  description: 'Jalali, the Tehran date it starts on',
};
const NAME = {
  type: 'string',
  example: 'صبح',
  description: '«صبح», «عصر», «شب», «تعطیل», or a custom name',
};
const instant = (example: string) => ({
  type: 'string',
  format: 'date-time',
  example,
});
const clockTime = (example: string) => ({
  type: 'string',
  example,
  description: 'HH:mm on the Tehran clock',
});

/** An object all of whose fields are always there. */
function objectOf<T extends Record<string, object>>(properties: T) {
  return { type: 'object', required: Object.keys(properties), properties };
}

const listOf = <T extends object>(items: T) => ({ type: 'array', items });

const SHIFT = {
  name: NAME,
  from: clockTime('06:00'),
  to: clockTime('18:00'),
};
const SEGMENT = {
  ...SHIFT,
  startsAt: instant('2027-01-06T02:30:00.000Z'),
  endsAt: instant('2027-01-06T14:30:00.000Z'),
};

export const CreatedShiftProgramSchema = objectOf({ id: ID });

export const ShiftProgramsSchema = listOf(
  objectOf({
    id: ID,
    name: { type: 'string', example: 'برنامه هفتگی' },
    kind: {
      type: 'string',
      enum: ['one_time', 'repeating'],
      example: 'repeating',
    },
    startsAt: instant('2027-01-02T02:30:00.000Z'),
    cycleDays: { type: 'integer', example: 7 },
    status: {
      type: 'string',
      enum: ['not_started', 'running', 'ended'],
      example: 'running',
      description:
        'A repeating program runs until a later repeating one starts, also underneath a one-time one',
    },
    days: {
      ...listOf(objectOf({ shifts: listOf(objectOf(SHIFT)) })),
      description: 'One per cycle day; a closed day has no shifts',
    },
  }),
);

export const ShiftDaysSchema = listOf(
  objectOf({
    date: JALALI_DATE,
    startsAt: instant('2027-01-06T02:30:00.000Z'),
    endsAt: instant('2027-01-07T02:30:00.000Z'),
    programName: {
      type: 'string',
      nullable: true,
      example: 'برنامه هفتگی',
      description: 'null for a corrected day no program covers any more',
    },
    corrected: { type: 'boolean', example: false },
    segments: {
      ...listOf(
        objectOf({
          ...SEGMENT,
          closedGap: {
            type: 'boolean',
            example: false,
            description:
              'A «تعطیل» the program left as a gap; false for an explicit one',
          },
        }),
      ),
      description: 'The whole day in order, with no hole and no overlap',
    },
  }),
);

export const CurrentShiftSchema = {
  ...objectOf({ date: JALALI_DATE, ...SEGMENT }),
  nullable: true,
  description: 'null when no program covers now',
};

export const RecentShiftsSchema = listOf(
  objectOf({ date: JALALI_DATE, name: NAME }),
);

const DAY_REFERENCE = {
  dayIndex: {
    type: 'integer',
    example: 1,
    description: 'The cycle day, counted from 1; for a program only',
  },
  date: {
    type: 'string',
    example: '1405/10/16',
    description: 'The Jalali date of the day; for a correction only',
  },
};

export const ShiftsOverlapSchema = domainErrorSchema(
  'shifts-overlap',
  'Shifts Overlap',
  400,
  'شیفت های "صبح" و "عصر" روز 1 روی هم افتاده اند',
  {
    ...DAY_REFERENCE,
    first: { type: 'string', example: 'صبح' },
    second: { type: 'string', example: 'عصر' },
  },
);

export const ShiftOutsideDaySchema = domainErrorSchema(
  'shift-outside-day',
  'Shift Outside Day',
  400,
  'شیفت "شب" از پایان روز می گذرد',
  { ...DAY_REFERENCE, shift: { type: 'string', example: 'شب' } },
);

export const ShiftProgramStartsTooEarlySchema = domainErrorSchema(
  'shift-program-starts-too-early',
  'Shift Program Starts Too Early',
  409,
  'برنامه جدید نمی تواند پیش از پایان شیفت در جریان شروع شود',
);

export const ShiftProgramAlreadyStartedSchema = domainErrorSchema(
  'shift-program-already-started',
  'Shift Program Already Started',
  409,
  'برنامه ای که شروع شده قابل ویرایش یا لغو نیست',
  { programId: ID },
);

export const CurrentShiftCannotBeCorrectedSchema = domainErrorSchema(
  'current-shift-cannot-be-corrected',
  'Current Shift Cannot Be Corrected',
  409,
  'شیفت در جریان تا پایان آن قابل اصلاح نیست',
);

export const ShiftDayNotFoundSchema = domainErrorSchema(
  'shift-day-not-found',
  'Shift Day Not Found',
  404,
  'برای این تاریخ برنامه شیفتی وجود ندارد',
  { date: { type: 'string', example: '1405/10/16' } },
);
