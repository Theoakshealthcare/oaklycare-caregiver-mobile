import { walletService } from "../src/services/wallet.service";
import { sharePayslip } from "../src/wallet/payslip";

const mockCreate = jest.fn();
const mockWrite = jest.fn();
jest.mock("expo-file-system", () => ({
  Paths: { cache: "file:///cache/" },
  File: jest.fn().mockImplementation((_dir: string, name: string) => ({
    uri: `file:///cache/${name}`,
    create: (...args: unknown[]) => mockCreate(...args),
    write: (...args: unknown[]) => mockWrite(...args),
  })),
}));
const mockIsAvailable = jest.fn();
const mockShare = jest.fn();
jest.mock("expo-sharing", () => ({
  isAvailableAsync: () => mockIsAvailable(),
  shareAsync: (...args: unknown[]) => mockShare(...args),
}));

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]); // "%PDF-"

describe("sharePayslip (CG-X: the server's PDF)", () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
    mockIsAvailable.mockResolvedValue(true);
    mockShare.mockResolvedValue(undefined);
  });

  it("fetches the month's PDF from the server, saves the bytes to the cache and opens the share sheet on a .pdf", async () => {
    const get = jest.spyOn(walletService, "getPayslipPdf").mockResolvedValue(PDF);
    await sharePayslip("2026-11");
    expect(get).toHaveBeenCalledWith("2026-11");
    expect(mockCreate).toHaveBeenCalledWith({ overwrite: true });
    expect(mockWrite).toHaveBeenCalledWith(PDF);
    expect(mockShare).toHaveBeenCalledWith("file:///cache/payslip_2026-11.pdf", {
      mimeType: "application/pdf",
      UTI: "com.adobe.pdf",
      dialogTitle: "Payslip November 2026",
    });
  });

  it("explains when this device cannot share files, before asking the server", async () => {
    const get = jest.spyOn(walletService, "getPayslipPdf").mockResolvedValue(PDF);
    mockIsAvailable.mockResolvedValue(false);
    await expect(sharePayslip("2026-11")).rejects.toThrow("Sharing isn't available on this device.");
    expect(get).not.toHaveBeenCalled();
    expect(mockShare).not.toHaveBeenCalled();
  });

  it("a server failure reaches the caller and nothing is shared", async () => {
    jest.spyOn(walletService, "getPayslipPdf").mockRejectedValue(new Error("boom"));
    await expect(sharePayslip("2026-11")).rejects.toThrow("boom");
    expect(mockShare).not.toHaveBeenCalled();
  });
});
