import type { Offer } from '../types';
import { getTodayDateString } from './dateUtils';
import { formatDateRange } from './formatters';

const parseDateOnly = (dateString?: string) => {
  if (!dateString) return undefined;

  const [year, month, day] = dateString.split('-').map(Number);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return undefined;

  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return undefined;

  date.setHours(0, 0, 0, 0);
  return date;
};

const getTodayDate = (todayString = getTodayDateString()) => {
  const parsedToday = parseDateOnly(todayString) ?? new Date();
  parsedToday.setHours(0, 0, 0, 0);
  return parsedToday;
};

export const isOfferCurrentlyActive = (offer: Offer, todayString?: string) => {
  if (!offer.isActive) return false;

  const today = getTodayDate(todayString);
  const startDate = parseDateOnly(offer.startDate);
  const endDate = parseDateOnly(offer.endDate);

  // Active offer filtering: date bounds are applied only when valid dates exist.
  if (startDate && startDate > today) return false;
  if (endDate && endDate < today) return false;

  return true;
};

export const sortOffersByLatest = (offers: Offer[]) =>
  [...offers].sort((left, right) => {
    const leftDate = left.createdAt || left.updatedAt || left.startDate || '';
    const rightDate = right.createdAt || right.updatedAt || right.startDate || '';
    return rightDate.localeCompare(leftDate);
  });

export const getOfferDateRangeLabel = (offer: Pick<Offer, 'startDate' | 'endDate'>) => {
  if (offer.startDate || offer.endDate) return formatDateRange(offer.startDate, offer.endDate);
  return 'Open offer';
};
