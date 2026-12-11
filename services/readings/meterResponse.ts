import type { MeterReading } from './meterStore.js';

export function presentMeterReading(reading: MeterReading) {
  return { ...reading, kwh: reading.kwh.toFixed(3) };
}
