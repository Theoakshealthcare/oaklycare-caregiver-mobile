import React from "react";
import { Linking } from "react-native";

import { sessionLine, startLabel, statusChip } from "@/src/booking/bookingCardModel";
import { packageOf } from "@/src/booking/packageModel";
import { ActionChip, BookingAvatar, BookingCardFrame, BookingLine, PackageBadges } from "@/src/components/booking/BookingBlocks";
import type { Booking } from "@/src/services/booking.service";
import { formatDuration, formatVisitTime } from "@/src/utils/dates";
import { buildDirectionsUrl, directionsTarget } from "@/src/utils/maps";
import { dayLabel, progressLabel, visitDayOf } from "@/src/visit/seriesModel";

interface Props {
  booking: Booking;
  onView: () => void;
  onStart: () => void;
}

/**
 * A booking this caregiver holds (Bookings, "Upcoming" and "Completed"). The patient is the caregiver's own now, so the
 * name shows. "Start Service" opens the visit steps, as Home's "Clock in" does; "Get Direction" hands off to the phone's maps
 * app (no in-app map) and only shows while the visit is live and the booking really carries coordinates.
 */
const AssignedCard: React.FC<Props> = ({ booking, onView, onStart }) => {
  const name = booking.patient_details?.full_name ?? "Patient";
  const destination = directionsTarget(booking);
  const start = startLabel(booking.status);
  const address = [booking.patient_address, booking.patient_city].filter(Boolean).join(", ");
  const pkg = packageOf(booking);
  const day = visitDayOf(booking);  // a recurring booking: which day this is (its time below is that day's)
  return (
    <BookingCardFrame
      testID="assigned-card"
      avatar={<BookingAvatar initial={name.trim().charAt(0).toUpperCase() || undefined} />}
      name={name}
      status={statusChip(booking.status)}
      service={booking.assistance_type}
      badges={pkg ? <PackageBadges term={pkg.termLabel} /> : null}
      price={sessionLine(booking)}
      onOpen={onView}
      lines={
        <>
          {pkg ? <BookingLine icon="package" text={pkg.slotLabel} testID="booking-package" /> : null}
          {address ? <BookingLine icon="calendar" text={address} testID="booking-address" /> : null}
          <BookingLine icon="clock" text={`${formatVisitTime(booking.scheduled_date)} • ${formatDuration(booking.duration_hours)}`} />
          {day ? <BookingLine icon="calendar" text={`${dayLabel(day)} • ${progressLabel(day)}`} testID="booking-series-day" /> : null}
        </>
      }
      actions={
        <>
          <ActionChip label="View Details" icon="file-text" onPress={onView} />
          {start ? <ActionChip label={start} onPress={onStart} /> : null}
          {destination ? (
            <ActionChip label="Get Direction" icon="map-pin" onPress={() => void Linking.openURL(buildDirectionsUrl(destination))} />
          ) : null}
        </>
      }
    />
  );
};

export default AssignedCard;
