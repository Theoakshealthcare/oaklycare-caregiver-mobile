import type React from "react";

import UrgentFlow from "@/src/components/fall/UrgentFlow";
import { BUNDLED_MESSAGES, DEFAULT_EMERGENCY_NUMBER } from "@/src/domain/fallguard";
import { useFallguardConfig } from "@/src/hooks/useFallguard";
import { useMe } from "@/src/hooks/queries";
import { useNav } from "@/src/navigation/Navigations";

/**
 * The Urgent screen opened by "I need help now" from the FallGuard home. It reads the server's wording and emergency number when the
 * config is already loaded, and otherwise uses the bundled copy and 112, so it never waits for the network.
 */
const FallUrgent: React.FC = () => {
  const navigation = useNav();
  const config = useFallguardConfig().data;
  const patient = useMe().data?.patient;
  return (
    <UrgentFlow
      triggered={[]}
      message={config?.messages["urgent.message"] ?? BUNDLED_MESSAGES["urgent.message"]}
      emergencyNumber={config?.emergencyNumber ?? DEFAULT_EMERGENCY_NUMBER}
      contact={patient?.emergency_contact_phone ? { name: patient.emergency_contact_name ?? "my emergency contact", phone: patient.emergency_contact_phone } : null}
      continueLabel="I have read this"
      onContinue={() => navigation.goBack()}
    />
  );
};

export default FallUrgent;
