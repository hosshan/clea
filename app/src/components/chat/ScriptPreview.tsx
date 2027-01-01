// ScriptPreview component for displaying Python script code
import { Code, Copy, Check } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../ui/Button';
import { Badge } from '../ui/badge';
import type { Script } from '../../types/script';

interface ScriptPreviewProps {
  script: Script;
  onEdit?: () => void;
  onExecute?: () => void;
  showActions?: boolean;
}

export function ScriptPreview({
  script,
  onEdit,
  onExecute,
  showActions = true,
}: ScriptPreviewProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(script.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      console.error('Failed to copy script:', error);
    }
  };

  const isTransformation = script.scriptType === 'transformation';
  const isPending = script.executionState === 'pending';
  const isRunning = script.executionState === 'running';
  const isCompleted = script.executionState === 'completed';
  const isFailed = script.executionState === 'failed';

  return (
    <div className="border rounded-lg overflow-hidden bg-background w-full max-w-full min-w-0">
      {/* Header */}
      <div className="flex items-center justify-between p-2 bg-muted/50 border-b overflow-hidden min-w-0">
        <div className="flex items-center gap-2">
          <Code className="w-4 h-4 text-muted-foreground" />
          <span className="text-xs font-medium">Python スクリプト</span>
          <Badge
            variant={
              isTransformation
                ? 'default'
                : isFailed
                ? 'destructive'
                : 'secondary'
            }
            className="text-xs"
          >
            {script.scriptType}
          </Badge>
          {isRunning && (
            <Badge variant="secondary" className="text-xs">
              実行中…
            </Badge>
          )}
          {isCompleted && (
            <Badge variant="default" className="text-xs bg-green-600">
              完了
            </Badge>
          )}
          {isFailed && (
            <Badge variant="destructive" className="text-xs">
              失敗
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={handleCopy}
            className="h-6 px-2"
          >
            {copied ? (
              <Check className="w-3 h-3" />
            ) : (
              <Copy className="w-3 h-3" />
            )}
          </Button>
        </div>
      </div>

      {/* Script content */}
      <div className="relative w-full max-w-full min-w-0 overflow-hidden">
        <pre className="p-3 text-xs font-mono overflow-x-auto bg-muted/30 max-h-64 overflow-y-auto w-full min-w-0">
          <code className="block min-w-0 break-all">{script.content}</code>
        </pre>
      </div>

      {/* Actions */}
      {showActions && (
        <div className="flex items-center justify-end gap-2 p-2 border-t bg-muted/30">
          {onEdit && (
            <Button
              variant="outline"
              size="sm"
              onClick={onEdit}
              disabled={isRunning}
            >
              編集
            </Button>
          )}
          {onExecute && isPending && (
            <Button
              size="sm"
              onClick={onExecute}
              disabled={isRunning}
            >
              {isTransformation ? '承認して実行' : '実行'}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

