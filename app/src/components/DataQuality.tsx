import React, { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Loader2, AlertCircle, CheckCircle2, TrendingDown, Copy, AlertTriangle } from 'lucide-react';
import { errorMessage } from '@/hooks/useTauri';
import type { CsvData } from '@/types/csv';

interface DataQualityProps {
  isOpen: boolean;
  onClose: () => void;
  csvData: CsvData;
  /** 指定した行（データ全体での位置、0始まり）を表から削除する */
  onRemoveRows: (rowIndices: number[], label: string) => void;
}

interface QualityReport {
  total_rows: number;
  total_columns: number;
  completeness: number;
  column_reports: ColumnQualityReport[];
  duplicates: DuplicateReport;
  outliers: OutlierReport;
}

interface ColumnQualityReport {
  column_index: number;
  column_name: string;
  total_values: number;
  empty_count: number;
  unique_count: number;
  completeness: number;
  uniqueness: number;
  data_type_consistency: number;
  dominant_type: string;
}

interface DuplicateReport {
  total_duplicates: number;
  duplicate_rows: DuplicateRow[];
}

interface DuplicateRow {
  row_indices: number[];
  count: number;
}

interface OutlierReport {
  total_outliers: number;
  outlier_details: OutlierDetail[];
}

interface OutlierDetail {
  row_index: number;
  column_index: number;
  column_name: string;
  value: string;
  z_score: number;
  method: string;
}

export const DataQuality: React.FC<DataQualityProps> = ({
  isOpen,
  onClose,
  csvData,
  onRemoveRows,
}) => {
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [report, setReport] = useState<QualityReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  // 開いたときと、行を消したあとに調べ直す。古いデータの結果で行を消さないように、前の結果は捨てる
  useEffect(() => {
    setReport(null);
    setError(null);
    if (!isOpen) return;
    let current = true;
    setIsAnalyzing(true);
    invoke<QualityReport>('generate_quality_report', { data: csvData })
      .then((result) => current && setReport(result))
      .catch((err) => current && setError(errorMessage(err)))
      .finally(() => current && setIsAnalyzing(false));
    return () => {
      current = false;
    };
  }, [isOpen, csvData]);

  /** 重複した行のうち、最初の1行を残して消す */
  const handleRemoveDuplicates = () => {
    if (!report) return;
    const rows = report.duplicates.duplicate_rows.flatMap((d) => d.row_indices.slice(1));
    onRemoveRows(rows, `重複した${rows.length}行を削除`);
  };

  const outlierRows = [...new Set(report?.outliers.outlier_details.map((o) => o.row_index))];

  const getQualityColor = (value: number): string => {
    if (value >= 0.9) return 'text-green-600';
    if (value >= 0.7) return 'text-yellow-600';
    return 'text-red-600';
  };

  const formatPercentage = (value: number): string => {
    return `${(value * 100).toFixed(1)}%`;
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-6xl max-h-[90vh] flex flex-col">
        <DialogHeader className="flex-shrink-0">
          <DialogTitle>データの品質</DialogTitle>
          <DialogDescription>
            空欄・重複・外れ値を調べます。削除した行は元に戻せます
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto">
          <div className="space-y-4 p-1">
            {/* Action Buttons */}
            <div className="flex gap-2">
              {isAnalyzing && (
                <span className="flex items-center text-sm text-muted-foreground">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  調べています…
                </span>
              )}
              {report && (
                <>
                  {report.duplicates.total_duplicates > 0 && (
                    <Button
                      onClick={handleRemoveDuplicates}
                      variant="destructive"
                    >
                      <Copy className="mr-2 h-4 w-4" />
                      重複した{report.duplicates.total_duplicates}行を削除
                    </Button>
                  )}
                  {report.outliers.total_outliers > 0 && (
                    <Button
                      onClick={() => onRemoveRows(outlierRows, `外れ値を含む${outlierRows.length}行を削除`)}
                      variant="destructive"
                    >
                      <TrendingDown className="mr-2 h-4 w-4" />
                      外れ値を含む{outlierRows.length}行を削除
                    </Button>
                  )}
                </>
              )}
            </div>

            {/* Error Alert */}
            {error && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            {/* Quality Report */}
            {report && (
              <Tabs defaultValue="overview" className="w-full">
                <TabsList className="grid w-full grid-cols-4">
                  <TabsTrigger value="overview">概要</TabsTrigger>
                  <TabsTrigger value="columns">列ごと</TabsTrigger>
                  <TabsTrigger value="duplicates">
                    重複 {report.duplicates.total_duplicates > 0 && (
                      <Badge variant="destructive" className="ml-2">
                        {report.duplicates.total_duplicates}
                      </Badge>
                    )}
                  </TabsTrigger>
                  <TabsTrigger value="outliers">
                    外れ値 {report.outliers.total_outliers > 0 && (
                      <Badge variant="destructive" className="ml-2">
                        {report.outliers.total_outliers}
                      </Badge>
                    )}
                  </TabsTrigger>
                </TabsList>

                {/* Overview Tab */}
                <TabsContent value="overview" className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="border rounded-lg p-4">
                      <div className="text-sm text-muted-foreground">行数</div>
                      <div className="text-2xl font-bold">{report.total_rows.toLocaleString()}</div>
                    </div>
                    <div className="border rounded-lg p-4">
                      <div className="text-sm text-muted-foreground">列数</div>
                      <div className="text-2xl font-bold">{report.total_columns}</div>
                    </div>
                    <div className="border rounded-lg p-4">
                      <div className="text-sm text-muted-foreground">入力済みの割合</div>
                      <div className={`text-2xl font-bold ${getQualityColor(report.completeness)}`}>
                        {formatPercentage(report.completeness)}
                      </div>
                    </div>
                    <div className="border rounded-lg p-4">
                      <div className="text-sm text-muted-foreground">評価</div>
                      <div className={`text-2xl font-bold ${getQualityColor(report.completeness)}`}>
                        {report.completeness >= 0.9 ? '良好' : report.completeness >= 0.7 ? 'おおむね良好' : '要確認'}
                      </div>
                    </div>
                  </div>

                  {/* Quick Issues Summary */}
                  <div className="space-y-2">
                    <h3 className="text-sm font-semibold">見つかった問題</h3>
                    {report.duplicates.total_duplicates === 0 && report.outliers.total_outliers === 0 && (
                      <Alert>
                        <CheckCircle2 className="h-4 w-4" />
                        <AlertDescription>
                          問題は見つかりませんでした
                        </AlertDescription>
                      </Alert>
                    )}
                    {report.duplicates.total_duplicates > 0 && (
                      <Alert variant="destructive">
                        <AlertTriangle className="h-4 w-4" />
                        <AlertDescription>
                          重複した行が{report.duplicates.total_duplicates}行あります
                        </AlertDescription>
                      </Alert>
                    )}
                    {report.outliers.total_outliers > 0 && (
                      <Alert variant="destructive">
                        <AlertTriangle className="h-4 w-4" />
                        <AlertDescription>
                          外れ値が{report.outliers.total_outliers}件あります
                        </AlertDescription>
                      </Alert>
                    )}
                  </div>
                </TabsContent>

                {/* Column Quality Tab */}
                <TabsContent value="columns">
                  <div className="border rounded-md">
                    <ScrollArea className="h-96">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>列</TableHead>
                            <TableHead>種類</TableHead>
                            <TableHead>入力済み</TableHead>
                            <TableHead>重複のなさ</TableHead>
                            <TableHead>型のそろい方</TableHead>
                            <TableHead>空欄</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {report.column_reports.map((col) => (
                            <TableRow key={col.column_index}>
                              <TableCell className="font-medium">{col.column_name}</TableCell>
                              <TableCell>
                                <Badge variant="outline">{col.dominant_type}</Badge>
                              </TableCell>
                              <TableCell className={getQualityColor(col.completeness)}>
                                {formatPercentage(col.completeness)}
                              </TableCell>
                              <TableCell>{formatPercentage(col.uniqueness)}</TableCell>
                              <TableCell className={getQualityColor(col.data_type_consistency)}>
                                {formatPercentage(col.data_type_consistency)}
                              </TableCell>
                              <TableCell>{col.empty_count}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </ScrollArea>
                  </div>
                </TabsContent>

                {/* Duplicates Tab */}
                <TabsContent value="duplicates">
                  {report.duplicates.total_duplicates === 0 ? (
                    <Alert>
                      <CheckCircle2 className="h-4 w-4" />
                      <AlertDescription>重複した行はありません</AlertDescription>
                    </Alert>
                  ) : (
                    <div className="border rounded-md">
                      <ScrollArea className="h-96">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>行番号</TableHead>
                              <TableHead>件数</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {report.duplicates.duplicate_rows.slice(0, 100).map((dup, idx) => (
                              <TableRow key={idx}>
                                <TableCell className="font-mono text-xs">
                                  {dup.row_indices.slice(0, 5).map(i => i + 1).join(', ')}
                                  {dup.row_indices.length > 5 && '...'}
                                </TableCell>
                                <TableCell>{dup.count}</TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </ScrollArea>
                    </div>
                  )}
                </TabsContent>

                {/* Outliers Tab */}
                <TabsContent value="outliers">
                  {report.outliers.total_outliers === 0 ? (
                    <Alert>
                      <CheckCircle2 className="h-4 w-4" />
                      <AlertDescription>外れ値はありません</AlertDescription>
                    </Alert>
                  ) : (
                    <div className="border rounded-md">
                      <ScrollArea className="h-96">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>行</TableHead>
                              <TableHead>列</TableHead>
                              <TableHead>値</TableHead>
                              <TableHead>Z-Score</TableHead>
                              <TableHead>判定方法</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {report.outliers.outlier_details.slice(0, 100).map((outlier, idx) => (
                              <TableRow key={idx}>
                                <TableCell>{outlier.row_index + 1}</TableCell>
                                <TableCell>{outlier.column_name}</TableCell>
                                <TableCell className="font-mono text-xs">{outlier.value}</TableCell>
                                <TableCell>{outlier.z_score.toFixed(2)}</TableCell>
                                <TableCell>
                                  <Badge variant="outline">{outlier.method}</Badge>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </ScrollArea>
                    </div>
                  )}
                </TabsContent>
              </Tabs>
            )}
          </div>
        </div>

        <DialogFooter className="flex-shrink-0">
          <Button variant="outline" onClick={onClose}>
            閉じる
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
