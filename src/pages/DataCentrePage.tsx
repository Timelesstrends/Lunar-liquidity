import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import { RefreshCw, Upload } from 'lucide-react';
import { uploadCsvDataset } from '../services/apiClient.ts';
import { logDataSourceImport } from '../services/firestoreService.ts';
import type { DataSourceMetadata, Timeframe } from '../shared/types.ts';

interface DataCentrePageProps {
  sources: DataSourceMetadata[];
  refreshing: boolean;
  onRefreshFeeds: () => Promise<void>;
  onSourcesUpdated: (sources: DataSourceMetadata[]) => void;
  user: User | null;
}

export const DataCentrePage: React.FC<DataCentrePageProps> = ({
  sources,
  refreshing,
  onRefreshFeeds,
  onSourcesUpdated,
  user,
}) => {
  const [uploadTimeframe, setUploadTimeframe] = useState<Timeframe>('H1');
  const [sourceLabel, setSourceLabel] = useState<string>('Dukascopy XAUUSD CSV');
  const [uploading, setUploading] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setUploadError(null);
    setUploadSuccess(null);

    try {
      if (file.size > 24 * 1024 * 1024) {
        throw new Error('CSV file exceeds 24MB limit.');
      }
      const csvContent = await file.text();
      const res = await uploadCsvDataset({
        csvContent,
        timeframe: uploadTimeframe,
        sourceName: sourceLabel.trim() || file.name,
      });
      onSourcesUpdated(res.sources);
      if (user) {
        await logDataSourceImport(user.uid, res.meta);
      }
      setUploadSuccess(
        `Validated and loaded ${res.meta.candleCount.toLocaleString()} ${res.meta.timeframe} candles (${res.meta.startDate} to ${res.meta.endDate}).`
      );
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to parse CSV file.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-6">
      {/* Data Acquisition & Provenance Header */}
      <section className="bg-[#192535] border border-[#253447] rounded-lg p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-lg font-display font-semibold text-[#D9DDE4]">
            XAUUSD Historical Data Centre
          </h1>
          <p className="text-xs text-[#8D99AE]">
            Automatic market data retrieval, CSV fallback ingestion, duplicate/gap auditing, and UTC normalization.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefreshFeeds}
          disabled={refreshing}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-[#C6A66A] text-[#10151D] hover:bg-[#d3b67e] disabled:opacity-50 transition-colors whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          {refreshing ? 'Refreshing Feeds...' : 'Refresh Automatic Feeds'}
        </button>
      </section>

      {/* Active Data Sources & Quality Audit Table */}
      <section className="bg-[#192535] border border-[#253447] rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-[#253447]">
          <h2 className="text-sm font-display font-semibold text-[#D9DDE4]">
            Dataset Provenance &amp; Quality Audit
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#141D29] border-b border-[#253447] text-[#8D99AE]">
                <th className="py-3 px-4 font-medium">TF</th>
                <th className="py-3 px-4 font-medium">Source / Provider</th>
                <th className="py-3 px-4 font-medium">Coverage</th>
                <th className="py-3 px-4 font-medium text-right">Candles</th>
                <th className="py-3 px-4 font-medium text-right">Missing Gaps</th>
                <th className="py-3 px-4 font-medium text-right">Roll / Open Jumps</th>
                <th className="py-3 px-4 font-medium text-right">Duplicates</th>
                <th className="py-3 px-4 font-medium text-right">Malformed OHLC</th>
                <th className="py-3 px-4 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#253447] font-mono tabular-nums">
              {sources.map((src) => (
                <tr key={src.timeframe} className="hover:bg-[#141D29]/60">
                  <td className="py-3 px-4 font-semibold text-[#C6A66A]">{src.timeframe}</td>
                  <td className="py-3 px-4 font-sans">
                    <div className="text-[#D9DDE4] font-medium">{src.sourceName}</div>
                    <div className="text-[11px] text-[#8D99AE]">{src.provider}</div>
                  </td>
                  <td className="py-3 px-4 text-[#D9DDE4]">
                    {src.startDate} → {src.endDate}
                  </td>
                  <td className="py-3 px-4 text-right text-[#D9DDE4]">
                    {src.candleCount.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right text-[#8D99AE]">{src.missingCount}</td>
                  <td className="py-3 px-4 text-right text-[#8D99AE]">{src.rollGapCount ?? 0}</td>
                  <td className="py-3 px-4 text-right text-[#8D99AE]">{src.duplicateCount}</td>
                  <td className="py-3 px-4 text-right text-[#8D99AE]">{src.invalidOhlcCount}</td>
                  <td
                    className={`py-3 px-4 font-sans font-medium ${
                      src.status === 'Validated'
                        ? 'text-[#36B58A]'
                        : src.status === 'Partial Coverage'
                          ? 'text-[#C6A66A]'
                          : 'text-[#D66D72]'
                    }`}
                  >
                    {src.status}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Quality Warnings */}
        <div className="px-6 py-4 border-t border-[#253447] bg-[#141D29] space-y-1.5 text-xs text-[#8D99AE]">
          {sources.flatMap((s) =>
            s.warnings.map((w, idx) => (
              <div key={`${s.timeframe}-${idx}`}>
                <span className="font-mono text-[#C6A66A]">[{s.timeframe}]</span> {w}
              </div>
            ))
          )}
        </div>
      </section>

      {/* Manual CSV Import & Validation */}
      <section className="bg-[#192535] border border-[#253447] rounded-lg p-6 space-y-5">
        <div>
          <h2 className="text-sm font-display font-semibold text-[#D9DDE4]">
            Manual OTC XAUUSD CSV Import &amp; Validation
          </h2>
          <p className="text-xs text-[#8D99AE] mt-1">
            Supports Dukascopy, MetaTrader (<span className="font-mono">Date,Time,Open,High,Low,Close,Volume</span>), TradingView, or standard UTC OHLCV CSV exports.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
          <div className="space-y-1.5">
            <label className="block text-xs text-[#8D99AE]">Target Timeframe</label>
            <select
              value={uploadTimeframe}
              onChange={(e) => setUploadTimeframe(e.target.value as Timeframe)}
              className="w-full bg-[#10151D] border border-[#253447] rounded-md px-3 py-2 text-xs text-[#D9DDE4] focus:outline-none focus:border-[#C6A66A]"
            >
              <option value="D1">D1 (Daily)</option>
              <option value="H4">H4 (4-Hour)</option>
              <option value="H1">H1 (1-Hour)</option>
              <option value="M15">M15 (15-Minute)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs text-[#8D99AE]">Dataset Label</label>
            <input
              type="text"
              value={sourceLabel}
              onChange={(e) => setSourceLabel(e.target.value)}
              maxLength={100}
              className="w-full bg-[#10151D] border border-[#253447] rounded-md px-3 py-2 text-xs text-[#D9DDE4] focus:outline-none focus:border-[#C6A66A]"
            />
          </div>

          <div>
            <label className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-md border border-[#C6A66A] text-[#C6A66A] hover:bg-[#C6A66A]/10 cursor-pointer transition-colors">
              <Upload className="w-3.5 h-3.5" />
              {uploading ? 'Validating CSV...' : 'Select CSV File'}
              <input
                type="file"
                accept=".csv,.txt"
                onChange={handleFileChange}
                disabled={uploading}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        {uploadError && <div className="text-xs text-[#D66D72]">{uploadError}</div>}
        {uploadSuccess && <div className="text-xs text-[#36B58A]">{uploadSuccess}</div>}
      </section>
    </div>
  );
};
