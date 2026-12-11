export type Meter = {
  meterId: string;
  meterType: 'basic' | 'interval' | 'smart';
  status: 'active' | 'inactive';
  installedOn: string;
};

export type MeterReading = {
  meterId: string;
  intervalStart: string;
  intervalMinutes: 5 | 15 | 30;
  kwh: number;
  quality: 'A' | 'E';
};

const meters: Meter[] = [
  { meterId: 'M-1001', meterType: 'smart', status: 'active', installedOn: '2024-03-18' },
  { meterId: 'M-1002', meterType: 'basic', status: 'inactive', installedOn: '2019-07-02' },
];

const initialReadings: MeterReading[] = [
  { meterId: 'M-1001', intervalStart: '2026-12-01T00:00:00+10:00', intervalMinutes: 30, kwh: 0.412, quality: 'A' },
  { meterId: 'M-1001', intervalStart: '2026-12-01T00:30:00+10:00', intervalMinutes: 30, kwh: 0.398, quality: 'A' },
  { meterId: 'M-1001', intervalStart: '2026-12-01T01:00:00+10:00', intervalMinutes: 30, kwh: 0.405, quality: 'A' },
  { meterId: 'M-1001', intervalStart: '2026-12-01T01:30:00+10:00', intervalMinutes: 30, kwh: 0.377, quality: 'A' },
];

export class MeterStore {
  private readonly metersById = new Map(meters.map((meter) => [meter.meterId, { ...meter }]));
  private readonly readings = initialReadings.map((reading) => ({ ...reading }));

  meter(meterId: string): Meter | undefined {
    const meter = this.metersById.get(meterId);
    return meter ? { ...meter } : undefined;
  }

  readingsFor(meterId: string): MeterReading[] {
    return this.readings
      .filter((reading) => reading.meterId === meterId)
      .map((reading) => ({ ...reading }));
  }

  addReading(reading: MeterReading): MeterReading {
    const stored = { ...reading };
    this.readings.push(stored);
    return { ...stored };
  }
}
