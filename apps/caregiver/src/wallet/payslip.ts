import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";

import { walletService } from "@/src/services/wallet.service";
import { monthLabel } from "@/src/wallet/walletModel";

/**
 * The month's payslip, a PDF the server makes (CG-X, owner 2026-12-02; the app used to build a plain .txt here). It is saved in
 * the app cache only because the share sheet needs a file, then handed to the native share sheet (Save to Files, mail, WhatsApp).
 * iOS does not say whether the person saved or sent it, so the page after this never claims a download.
 */
export async function sharePayslip(month: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error("Sharing isn't available on this device.");
  }
  const bytes = await walletService.getPayslipPdf(month);
  const file = new File(Paths.cache, `payslip_${month}.pdf`);
  file.create({ overwrite: true });
  file.write(bytes);
  await Sharing.shareAsync(file.uri, {
    mimeType: "application/pdf",
    UTI: "com.adobe.pdf",
    dialogTitle: `Payslip ${monthLabel(month)}`,
  });
}
