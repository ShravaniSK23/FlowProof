'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  GitMerge,
  OctagonAlert,
  RefreshCw,
} from 'lucide-react';
import {
  CANONICAL_FIELDS,
  type CanonicalFieldName,
  type DatasetFieldMapping,
  type DatasetMappingPreview,
  type DatasetNormalisationResult,
} from '@flowproof/shared';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
  Input,
  Select,
  Table,
  TableCell,
  TableContainer,
  TableHead,
  TableHeaderCell,
  TableRow,
  useToast,
} from '@/components/ui';
import { ApiClientError, datasetsApi } from '@/services/api-client';

export interface FieldMapperStepProps {
  projectId: string;
  datasetId: string;
  datasetName: string;
  defaultCurrency: string;
  onBack: () => void;
  onNormalised: (result: DatasetNormalisationResult) => void;
}

export function FieldMapperStep({
  projectId,
  datasetId,
  datasetName,
  defaultCurrency,
  onBack,
  onNormalised,
}: FieldMapperStepProps) {
  const { addToast } = useToast();
  const [preview, setPreview] = useState<DatasetMappingPreview | null>(null);
  const [mapping, setMapping] = useState<DatasetFieldMapping>({ services: {} });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [normalising, setNormalising] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadInitialPreview = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await datasetsApi.getMappingPreview(projectId, datasetId);
      setPreview(data);
      setMapping(data.mapping);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to load field mapping preview.',
      );
    } finally {
      setLoading(false);
    }
  }, [projectId, datasetId]);

  useEffect(() => {
    void loadInitialPreview();
  }, [loadInitialPreview]);

  const getCanonicalForSource = (
    filename: string,
    sourceField: string,
  ): string => {
    const svcFields = mapping.services?.[filename]?.fields ?? {};
    for (const canonical of CANONICAL_FIELDS) {
      if (svcFields[canonical] === sourceField) {
        return canonical;
      }
    }
    return '';
  };

  const handleFieldAssignment = (
    filename: string,
    defaultSvc: string,
    sourceField: string,
    canonicalChoice: string,
  ) => {
    setMapping((prev) => {
      const existingSvc = prev.services?.[filename] ?? {
        serviceName: defaultSvc,
        fields: {},
      };
      const nextFields: Partial<Record<CanonicalFieldName, string>> = {
        ...existingSvc.fields,
      };

      // Clear any previous canonical assignment for this sourceField
      for (const c of CANONICAL_FIELDS) {
        if (nextFields[c] === sourceField) {
          delete nextFields[c];
        }
      }

      if (canonicalChoice) {
        nextFields[canonicalChoice as CanonicalFieldName] = sourceField;
      }

      return {
        ...prev,
        services: {
          ...prev.services,
          [filename]: {
            serviceName: existingSvc.serviceName ?? defaultSvc,
            fields: nextFields,
          },
        },
      };
    });
  };

  const handleServiceNameChange = (filename: string, serviceName: string) => {
    setMapping((prev) => {
      const existingSvc = prev.services?.[filename] ?? { fields: {} };
      return {
        ...prev,
        services: {
          ...prev.services,
          [filename]: {
            ...existingSvc,
            serviceName,
          },
        },
      };
    });
  };

  const handleRefreshPreview = async () => {
    setRefreshing(true);
    setErrorMsg(null);
    try {
      const updated = await datasetsApi.previewMapping(
        projectId,
        datasetId,
        mapping,
        defaultCurrency,
      );
      setPreview(updated);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Preview update failed.',
      );
    } finally {
      setRefreshing(false);
    }
  };

  const handleNormalise = async () => {
    setNormalising(true);
    setErrorMsg(null);
    try {
      const result = await datasetsApi.normalise(
        projectId,
        datasetId,
        mapping,
        defaultCurrency,
      );
      addToast(
        'success',
        `Normalised ${result.normalisedCount} records across ${result.correlation.totalTransactions} transactions.`,
      );
      onNormalised(result);
    } catch (err) {
      if (err instanceof ApiClientError) {
        const detailMsg = err.details?.[0]?.message;
        setErrorMsg(detailMsg ? `${err.message} (${detailMsg})` : err.message);
      } else {
        setErrorMsg('Normalisation failed.');
      }
      addToast('error', 'Field mapping or normalisation failed.');
    } finally {
      setNormalising(false);
    }
  };

  if (loading) {
    return (
      <Card>
        <p className="text-[13px] text-muted">
          Inspecting source fields and generating auto-suggested mappings...
        </p>
      </Card>
    );
  }

  if (!preview) {
    return (
      <Card>
        <p role="alert" className="text-[13px] text-status-open">
          {errorMsg ?? 'Unable to inspect dataset files.'}
        </p>
        <Button variant="secondary" size="sm" className="mt-3" onClick={onBack}>
          Back to upload
        </Button>
      </Card>
    );
  }

  const canonicalOptions = [
    { value: '', label: '(Ignore field)' },
    ...CANONICAL_FIELDS.map((field) => ({
      value: field,
      label: field,
    })),
  ];

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Step 3 — Map fields ({datasetName})</CardTitle>
            <p className="mt-0.5 text-[13px] text-muted">
              Match your source JSON columns to FlowProof canonical fields.
              Auto-suggested matches are pre-selected.
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={onBack}>
            Back to upload
          </Button>
        </CardHeader>

        <div className="flex flex-col gap-5">
          {preview.files.map((file) => {
            const currentServiceName =
              mapping.services?.[file.filename]?.serviceName ??
              file.serviceName;

            return (
              <div
                key={file.sourceFileId}
                className="rounded-card border border-border bg-bg/50 p-4"
              >
                <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <span className="font-mono text-[13px] font-semibold text-text">
                      {file.filename}
                    </span>
                    <span className="ml-2 text-[12px] text-muted">
                      ({file.recordCount} records)
                    </span>
                  </div>
                  <div className="w-56">
                    <Input
                      label="Service name"
                      value={currentServiceName}
                      onChange={(e) =>
                        handleServiceNameChange(file.filename, e.target.value)
                      }
                    />
                  </div>
                </div>

                <TableContainer>
                  <Table>
                    <TableHead>
                      <tr>
                        <TableHeaderCell>Your field</TableHeaderCell>
                        <TableHeaderCell className="w-10 text-center">
                          {' '}
                        </TableHeaderCell>
                        <TableHeaderCell>FlowProof field</TableHeaderCell>
                        <TableHeaderCell>Match</TableHeaderCell>
                      </tr>
                    </TableHead>
                    <tbody>
                      {file.suggestions.map((suggestion) => {
                        const selectedCanonical = getCanonicalForSource(
                          file.filename,
                          suggestion.sourceField,
                        );
                        return (
                          <TableRow key={suggestion.sourceField}>
                            <TableCell className="font-mono text-[13px] text-text">
                              {suggestion.sourceField}
                            </TableCell>
                            <TableCell className="text-center text-muted">
                              <ArrowRight
                                size={14}
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                            </TableCell>
                            <TableCell>
                              <Select
                                aria-label={`Map ${suggestion.sourceField} in ${file.filename}`}
                                value={selectedCanonical}
                                onChange={(e) =>
                                  handleFieldAssignment(
                                    file.filename,
                                    file.serviceName,
                                    suggestion.sourceField,
                                    e.target.value,
                                  )
                                }
                                options={canonicalOptions}
                              />
                            </TableCell>
                            <TableCell>
                              {suggestion.confidence === 'exact' ? (
                                <Badge className="bg-status-resolved-bg text-status-resolved">
                                  Exact
                                </Badge>
                              ) : suggestion.confidence === 'alias' ? (
                                <Badge className="bg-brand-50 text-brand-600">
                                  Suggested
                                </Badge>
                              ) : (
                                <span className="text-[12px] text-faint">
                                  Custom
                                </span>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </tbody>
                  </Table>
                </TableContainer>
              </div>
            );
          })}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void handleRefreshPreview()}
            disabled={refreshing || normalising}
          >
            <RefreshCw size={14} strokeWidth={1.75} />
            <span>{refreshing ? 'Refreshing...' : 'Refresh 3-record preview'}</span>
          </Button>

          <Button
            onClick={() => void handleNormalise()}
            disabled={normalising || refreshing}
          >
            <GitMerge size={15} strokeWidth={1.75} />
            <span>
              {normalising
                ? 'Normalising & correlating...'
                : 'Save mapping & normalise records'}
            </span>
          </Button>
        </div>
      </Card>

      {errorMsg ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-card border border-status-open bg-status-open-bg p-3 text-[13px] text-status-open"
        >
          <OctagonAlert size={16} strokeWidth={1.75} className="mt-0.5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Normalised preview (first 3 records)</CardTitle>
          {preview.errors.length === 0 && preview.previewRecords.length > 0 ? (
            <Badge className="bg-status-resolved-bg text-status-resolved">
              <CheckCircle2 size={12} strokeWidth={1.75} className="mr-1" />
              Ready to normalise
            </Badge>
          ) : null}
        </CardHeader>

        {preview.errors.length > 0 ? (
          <ul className="mb-3 flex flex-col gap-1 text-[13px] text-status-open">
            {preview.errors.map((err, i) => (
              <li key={i}>{err.message}</li>
            ))}
          </ul>
        ) : null}

        {preview.previewRecords.length > 0 ? (
          <TableContainer>
            <Table>
              <TableHead>
                <tr>
                  <TableHeaderCell>Transaction ID</TableHeaderCell>
                  <TableHeaderCell>Service</TableHeaderCell>
                  <TableHeaderCell>Event type</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                  <TableHeaderCell>Amount</TableHeaderCell>
                  <TableHeaderCell>Timestamp</TableHeaderCell>
                </tr>
              </TableHead>
              <tbody>
                {preview.previewRecords.map((rec, idx) => (
                  <TableRow key={`${rec.transaction_id}-${idx}`}>
                    <TableCell className="font-mono text-[13px] text-text">
                      {rec.transaction_id}
                    </TableCell>
                    <TableCell className="font-mono text-[13px]">
                      {rec.service_name}
                    </TableCell>
                    <TableCell className="font-mono text-[12px] text-muted">
                      {rec.event_type}
                    </TableCell>
                    <TableCell>{rec.status}</TableCell>
                    <TableCell className="font-mono tabular-nums">
                      {rec.amount !== undefined
                        ? `${rec.currency ?? ''} ${rec.amount.toLocaleString()}`.trim()
                        : '—'}
                    </TableCell>
                    <TableCell className="font-mono text-[12px] text-muted tabular-nums">
                      {rec.timestamp}
                    </TableCell>
                  </TableRow>
                ))}
              </tbody>
            </Table>
          </TableContainer>
        ) : (
          <p className="text-[13px] text-muted">
            Adjust field mappings above and refresh preview to inspect
            normalised records.
          </p>
        )}
      </Card>
    </div>
  );
}
