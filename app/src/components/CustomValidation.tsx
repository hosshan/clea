import React, { useState } from 'react';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Loader2, AlertCircle, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { errorMessage } from '@/hooks/useTauri';
import type { CsvData } from '@/types/csv';

interface CustomValidationProps {
  isOpen: boolean;
  onClose: () => void;
  csvData: CsvData;
}

interface ValidationRule {
  rule_type: 'range' | 'length' | 'pattern' | 'required' | 'unique';
  column_index: number;
  column_name: string;
  parameters: Record<string, string>;
  error_message?: string;
}

interface ValidationError {
  row_index: number;
  column_index: number;
  column_name: string;
  value: string;
  rule_type: string;
  message: string;
}

export const CustomValidation: React.FC<CustomValidationProps> = ({
  isOpen,
  onClose,
  csvData,
}) => {
  const [rules, setRules] = useState<ValidationRule[]>([]);
  const [errors, setErrors] = useState<ValidationError[]>([]);
  const [isValidating, setIsValidating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // New rule form state
  const [selectedColumn, setSelectedColumn] = useState<number>(0);
  const [ruleType, setRuleType] = useState<ValidationRule['rule_type']>('required');
  const [minValue, setMinValue] = useState('');
  const [maxValue, setMaxValue] = useState('');
  const [minLength, setMinLength] = useState('');
  const [maxLength, setMaxLength] = useState('');
  const [pattern, setPattern] = useState('');
  const [ruleMessage, setRuleMessage] = useState('');

  const handleAddRule = () => {
    const parameters: Record<string, string> = {};

    switch (ruleType) {
      case 'range':
        if (minValue) parameters.min = minValue;
        if (maxValue) parameters.max = maxValue;
        break;
      case 'length':
        if (minLength) parameters.min_length = minLength;
        if (maxLength) parameters.max_length = maxLength;
        break;
      case 'pattern':
        if (pattern) parameters.pattern = pattern;
        break;
    }

    const newRule: ValidationRule = {
      rule_type: ruleType,
      column_index: selectedColumn,
      column_name: csvData.headers[selectedColumn] || `列${selectedColumn + 1}`,
      parameters,
      error_message: ruleMessage || undefined,
    };

    setRules([...rules, newRule]);

    // Reset form
    setMinValue('');
    setMaxValue('');
    setMinLength('');
    setMaxLength('');
    setPattern('');
    setRuleMessage('');
  };

  const handleRemoveRule = (index: number) => {
    setRules(rules.filter((_, i) => i !== index));
  };

  const handleValidate = async () => {
    if (rules.length === 0) {
      setError('ルールを1つ以上追加してください');
      return;
    }

    setIsValidating(true);
    setError(null);
    try {
      const validationErrors = await invoke<ValidationError[]>('validate_with_rules', {
        data: csvData,
        rules: rules,
      });
      setErrors(validationErrors);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setIsValidating(false);
    }
  };

  const getRuleTypeLabel = (type: string): string => {
    const labels: Record<string, string> = {
      range: '数値の範囲',
      length: '文字数',
      pattern: '正規表現',
      required: '必須',
      unique: '重複なし',
    };
    return labels[type] || type;
  };

  const getRuleDescription = (rule: ValidationRule): string => {
    switch (rule.rule_type) {
      case 'range':
        return `${rule.parameters.min || '∞'} - ${rule.parameters.max || '∞'}`;
      case 'length':
        return `${rule.parameters.min_length || '0'} - ${rule.parameters.max_length || '∞'} chars`;
      case 'pattern':
        return rule.parameters.pattern || '';
      case 'required':
        return '空欄は不可';
      case 'unique':
        return '重複は不可';
      default:
        return '';
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-6xl max-h-[90vh] flex flex-col">
        <DialogHeader className="flex-shrink-0">
          <DialogTitle>入力ルールで検査</DialogTitle>
          <DialogDescription>
            列ごとにルールを決めて、外れている値を探します
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto">
          <div className="space-y-4 p-1">
            {/* Add Rule Form */}
            <div className="border rounded-lg p-4 space-y-4">
              <h3 className="text-sm font-semibold">ルールを追加</h3>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>列</Label>
                  <Select
                    value={selectedColumn.toString()}
                    onValueChange={(v) => setSelectedColumn(parseInt(v))}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {csvData.headers.map((header, idx) => (
                        <SelectItem key={idx} value={idx.toString()}>
                          {header}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>ルールの種類</Label>
                  <Select
                    value={ruleType}
                    onValueChange={(v) => setRuleType(v as ValidationRule['rule_type'])}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="required">必須</SelectItem>
                      <SelectItem value="unique">重複なし</SelectItem>
                      <SelectItem value="range">数値の範囲</SelectItem>
                      <SelectItem value="length">文字数</SelectItem>
                      <SelectItem value="pattern">正規表現</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Rule-specific parameters */}
              {ruleType === 'range' && (
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>最小値</Label>
                    <Input
                      type="number"
                      value={minValue}
                      onChange={(e) => setMinValue(e.target.value)}
                      placeholder="最小"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>最大値</Label>
                    <Input
                      type="number"
                      value={maxValue}
                      onChange={(e) => setMaxValue(e.target.value)}
                      placeholder="最大"
                    />
                  </div>
                </div>
              )}

              {ruleType === 'length' && (
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>最少文字数</Label>
                    <Input
                      type="number"
                      value={minLength}
                      onChange={(e) => setMinLength(e.target.value)}
                      placeholder="最少"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>最多文字数</Label>
                    <Input
                      type="number"
                      value={maxLength}
                      onChange={(e) => setMaxLength(e.target.value)}
                      placeholder="最多"
                    />
                  </div>
                </div>
              )}

              {ruleType === 'pattern' && (
                <div className="space-y-2">
                  <Label>正規表現</Label>
                  <Input
                    value={pattern}
                    onChange={(e) => setPattern(e.target.value)}
                    placeholder="e.g., ^[A-Z]{3}-\d{4}$"
                  />
                </div>
              )}

              <div className="space-y-2">
                <Label>エラーの文言（任意）</Label>
                <Input
                  value={ruleMessage}
                  onChange={(e) => setRuleMessage(e.target.value)}
                  placeholder="例: 部署名を入力してください"
                />
              </div>

              <Button onClick={handleAddRule} className="w-full">
                <Plus className="mr-2 h-4 w-4" />
                ルールを追加
              </Button>
            </div>

            {/* Current Rules */}
            {rules.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-semibold">追加したルール（{rules.length}件）</h3>
                <div className="border rounded-md">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>列</TableHead>
                        <TableHead>種類</TableHead>
                        <TableHead>条件</TableHead>
                        <TableHead>エラーの文言</TableHead>
                        <TableHead className="w-12"></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rules.map((rule, idx) => (
                        <TableRow key={idx}>
                          <TableCell className="font-medium">{rule.column_name}</TableCell>
                          <TableCell>
                            <Badge variant="outline">{getRuleTypeLabel(rule.rule_type)}</Badge>
                          </TableCell>
                          <TableCell className="text-xs">{getRuleDescription(rule)}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {rule.error_message || '-'}
                          </TableCell>
                          <TableCell>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleRemoveRule(idx)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}

            {/* Validate Button */}
            <Button
              onClick={handleValidate}
              disabled={isValidating || rules.length === 0}
              className="w-full"
            >
              {isValidating ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  検査しています…
                </>
              ) : (
                '検査する'
              )}
            </Button>

            {/* Error Alert */}
            {error && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            {/* Validation Results */}
            {errors !== null && errors.length === 0 && !isValidating && (
              <Alert>
                <CheckCircle2 className="h-4 w-4" />
                <AlertDescription>
                  すべての値がルールに合っています
                </AlertDescription>
              </Alert>
            )}

            {errors.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-semibold">
                  Validation Errors ({errors.length})
                </h3>
                <Alert variant="destructive">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription>
                    ルールに合わない値が{errors.length}件あります
                  </AlertDescription>
                </Alert>
                <div className="border rounded-md">
                  <ScrollArea className="h-64">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>行</TableHead>
                          <TableHead>列</TableHead>
                          <TableHead>値</TableHead>
                          <TableHead>ルール</TableHead>
                          <TableHead>内容</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {errors.slice(0, 100).map((err, idx) => (
                          <TableRow key={idx}>
                            <TableCell>{err.row_index + 1}</TableCell>
                            <TableCell>{err.column_name}</TableCell>
                            <TableCell className="font-mono text-xs">{err.value}</TableCell>
                            <TableCell>
                              <Badge variant="outline">{getRuleTypeLabel(err.rule_type)}</Badge>
                            </TableCell>
                            <TableCell className="text-xs">{err.message}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                    {errors.length > 100 && (
                      <div className="p-2 text-center text-sm text-muted-foreground">
                        Showing first 100 errors of {errors.length}
                      </div>
                    )}
                  </ScrollArea>
                </div>
              </div>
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
