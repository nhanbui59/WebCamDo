export const BranchCityCode = {
  HCM: 'HCM',
  HN: 'HN',
  DN: 'DN',
} as const;
export type BranchCityCode = (typeof BranchCityCode)[keyof typeof BranchCityCode];

export interface BranchLocationDto {
  readonly id: string;
  readonly code: string;
  readonly cityCode: BranchCityCode;
  readonly cityName: string;
  readonly districtName: string;
  readonly name: string;
  readonly address: string;
  readonly phone: string;
  readonly openHours: string;
  readonly capabilities: readonly string[];
  readonly supportsDoorstep: boolean;
}
