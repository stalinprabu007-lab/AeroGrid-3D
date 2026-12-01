import type { ChartDataset } from '../types/chart';

export const SERIES_PALETTE = [
  '#0284C7', // Actual - Deep Cobalt/Sky
  '#0D9488', // P75 - Precision Teal
  '#D97706', // P82.5 - Engineering Amber
  '#64748B', // P90 - Slate Graphite
  '#7C3AED', // Extra series 5
  '#E11D48', // Extra series 6
];

export const WIND_FARM_SEED_DATASETS: ChartDataset[] = [
  {
    id: 'hanumanthappa-gen',
    siteName: 'Hanumanthappa, Karnataka',
    capacity: '33.6 MW',
    title: 'Actual WF Gen. Vs Estimated WF Gen.',
    metricType: 'generation',
    unit: 'GWh',
    sourceLabel: 'Reference Workbook · Table 1',
    categories: ['2021-22', '2022-23', '2023-24', '2024-25', '2025-26'],
    series: [
      {
        id: 'actual',
        label: 'Actual WF Gen. Avg',
        color: SERIES_PALETTE[0],
        values: [4.19, 4.26, 4.23, 4.39, 4.93],
      },
      {
        id: 'p75',
        label: 'P75',
        color: SERIES_PALETTE[1],
        values: [4.49, 4.61, 4.45, 4.46, 5.26],
      },
      {
        id: 'p825',
        label: 'P82.5',
        color: SERIES_PALETTE[2],
        values: [4.25, 4.36, 4.21, 4.22, 4.99],
      },
      {
        id: 'p90',
        label: 'P90',
        color: SERIES_PALETTE[3],
        values: [3.93, 4.02, 3.89, 3.9, 4.63],
      },
    ],
  },
  {
    id: 'beluguppa-gen',
    siteName: 'Beluguppa, Andhra Pradesh',
    capacity: '5.4 MW',
    title: 'Actual WF Gen. Vs Estimated WF Gen.',
    metricType: 'generation',
    unit: 'GWh',
    sourceLabel: 'Reference Workbook · Table 2',
    categories: ['2021-22', '2022-23', '2023-24', '2024-25', '2025-26'],
    series: [
      {
        id: 'actual',
        label: 'Actual WF Gen. Avg',
        color: SERIES_PALETTE[0],
        values: [3.25, 3.43, 4.07, 3.78, 4.01],
      },
      {
        id: 'p75',
        label: 'P75',
        color: SERIES_PALETTE[1],
        values: [3.68, 3.73, 4.28, 4.01, 4.28],
      },
      {
        id: 'p825',
        label: 'P82.5',
        color: SERIES_PALETTE[2],
        values: [3.47, 3.51, 4.04, 3.79, 4.04],
      },
      {
        id: 'p90',
        label: 'P90',
        color: SERIES_PALETTE[3],
        values: [3.18, 3.22, 3.71, 3.49, 3.73],
      },
    ],
  },
  {
    id: 'hanumanthappa-plf',
    siteName: 'Hanumanthappa, Karnataka',
    capacity: '33.6 MW',
    title: 'Actual WF PLF. Vs Estimated WF PLF',
    metricType: 'plf',
    unit: '%',
    sourceLabel: 'Reference Workbook · Table 3',
    categories: ['2021-22', '2022-23', '2023-24', '2024-25', '2025-26'],
    series: [
      {
        id: 'actual',
        label: 'Actual WF PLF',
        color: SERIES_PALETTE[0],
        values: [22.8, 23.16, 22.98, 23.87, 26.82],
      },
      {
        id: 'p75',
        label: 'P75',
        color: SERIES_PALETTE[1],
        values: [24.42, 25.04, 24.18, 24.25, 28.58],
      },
      {
        id: 'p825',
        label: 'P82.5',
        color: SERIES_PALETTE[2],
        values: [23.11, 23.68, 22.87, 22.94, 27.12],
      },
      {
        id: 'p90',
        label: 'P90',
        color: SERIES_PALETTE[3],
        values: [21.35, 21.87, 21.12, 21.19, 25.17],
      },
    ],
  },
  {
    id: 'beluguppa-plf',
    siteName: 'Beluguppa, Andhra Pradesh',
    capacity: '5.4 MW',
    title: 'Actual WF PLF. Vs Estimated WF PLF',
    metricType: 'plf',
    unit: '%',
    sourceLabel: 'Reference Workbook · Table 4',
    categories: ['2021-22', '2022-23', '2023-24', '2024-25', '2025-26'],
    series: [
      {
        id: 'actual',
        label: 'Actual WF PLF',
        color: SERIES_PALETTE[0],
        values: [17.66, 18.63, 22.14, 20.56, 21.82],
      },
      {
        id: 'p75',
        label: 'P75',
        color: SERIES_PALETTE[1],
        values: [20.0, 20.26, 23.28, 21.81, 23.25],
      },
      {
        id: 'p825',
        label: 'P82.5',
        color: SERIES_PALETTE[2],
        values: [18.85, 19.07, 21.95, 20.6, 21.97],
      },
      {
        id: 'p90',
        label: 'P90',
        color: SERIES_PALETTE[3],
        values: [17.31, 17.49, 20.17, 18.99, 20.27],
      },
    ],
  },
];
