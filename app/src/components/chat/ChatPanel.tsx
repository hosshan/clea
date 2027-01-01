// ChatPanel component - main chat interface for AI assistant
import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Bot, Send, Loader2, X } from "lucide-react";
import { Button } from "../ui/Button";
import { Input } from "../ui/input";
import { Badge } from "../ui/badge";
import { ChatMessageComponent } from "./ChatMessage";
import { ProgressIndicator } from "./ProgressIndicator";
import { useChatStore } from "../../store/chatStore";
import { useCsvStore } from "../../store/csvStore";
import type { ChatMessage, ChatHistory } from "../../types/chat";
import type { Script, ExecutionResult, DataChange, Change } from "../../types/script";

interface ChatPanelProps {
  onClose?: () => void;
}

const normalizeExecutionResult = (raw: any | undefined | null): ExecutionResult | undefined => {
  if (!raw) return undefined;
  return {
    executionId: raw.executionId ?? raw.execution_id ?? "",
    startedAt: raw.startedAt ?? raw.started_at ?? new Date().toISOString(),
    completedAt: raw.completedAt ?? raw.completed_at,
    result: raw.result,
    error: raw.error,
  };
};

const normalizeScript = (raw: any | undefined | null): Script | undefined => {
  if (!raw) return undefined;
  return {
    id: raw.id,
    content: raw.content,
    scriptType: raw.scriptType ?? raw.script_type ?? "analysis",
    generatedAt: raw.generatedAt ?? raw.generated_at ?? new Date().toISOString(),
    userPrompt: raw.userPrompt ?? raw.user_prompt ?? "",
    executionState: raw.executionState ?? raw.execution_state ?? "pending",
    executionResult: normalizeExecutionResult(raw.executionResult ?? raw.execution_result),
  };
};

const normalizeChatMessage = (message: any): ChatMessage => {
  return {
    id: message.id,
    role: message.role,
    content: message.content,
    timestamp: message.timestamp,
    script: normalizeScript(message.script) ?? undefined,
    metadata: message.metadata
      ? {
          messageType: message.metadata.messageType ?? message.metadata.message_type,
          data: message.metadata.data,
        }
      : undefined,
  };
};

export function ChatPanel({ onClose }: ChatPanelProps) {
  const [input, setInput] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const {
    messages,
    executionProgress,
    isExecuting,
    addMessage,
    setExecutionProgress,
    setIsExecuting,
  } = useChatStore();

  const { data, currentFilePath } = useCsvStore();
  const { setCurrentHistory, setMessages } = useChatStore();

  // Load chat history when file changes
  useEffect(() => {
    const loadChatHistory = async () => {
      if (!currentFilePath) {
        setMessages([]);
        setCurrentHistory(null);
        return;
      }

      try {
        const response = (await invoke("load_chat_history", {
          csvPath: currentFilePath,
        })) as { history: any | null };

        if (response.history) {
          // Normalize ChatHistory (Rust returns camelCase via serde)
          const normalizedHistory: ChatHistory = {
            csvPath: response.history.csvPath ?? response.history.csv_path,
            messages: response.history.messages?.map(normalizeChatMessage) ?? [],
            createdAt: response.history.createdAt ?? response.history.created_at,
            updatedAt: response.history.updatedAt ?? response.history.updated_at,
          };
          const normalizedMessages = normalizedHistory.messages;
          setCurrentHistory(normalizedHistory);
          setMessages(normalizedMessages);
        } else {
          setCurrentHistory(null);
          setMessages([]);
        }
      } catch (error) {
        console.error("Failed to load chat history:", error);
        // Error recovery: continue with empty history instead of failing
        setCurrentHistory(null);
        setMessages([]);
        // Optionally show a non-intrusive notification
        // (we'll skip showing error to avoid disrupting user experience)
      }
    };

    loadChatHistory();
  }, [currentFilePath, setCurrentHistory, setMessages]);

  // Auto-scroll to bottom when messages change (optimized)
  const scrollToBottom = useCallback(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTo({
        top: scrollRef.current.scrollHeight,
        behavior: "smooth",
      });
    }
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, executionProgress, scrollToBottom]);

  // Listen for progress events
  useEffect(() => {
    const unlisten = getCurrentWebviewWindow().listen<any>("script-progress", (event) => {
      // Event payload structure: { executionId, progress: { ... } }
      const progressData = event.payload.progress || event.payload;
      setExecutionProgress(progressData);
      setIsExecuting(true);

      // Get current messages from store to avoid stale closure
      const currentMessages = useChatStore.getState().messages;
      const executionId = event.payload.executionId || progressData.executionId;
      const currentStep = progressData.currentStep || progressData.current_step || "処理しています…";

      // Update progress message
      const progressMessage: ChatMessage = {
        id: `progress-${executionId}`,
        role: "assistant",
        content: `処理中: ${currentStep}`,
        timestamp: new Date().toISOString(),
        metadata: {
          messageType: "progress",
          data: progressData,
        },
      };

      // Update or add progress message
      const existingIndex = currentMessages.findIndex((m) => m.id === `progress-${executionId}`);
      if (existingIndex >= 0) {
        // Update existing progress message
        const updatedMessages = [...currentMessages];
        updatedMessages[existingIndex] = progressMessage;
        useChatStore.getState().setMessages(updatedMessages);
      } else {
        addMessage(progressMessage);
      }
    });

    return () => {
      unlisten.then((fn) => fn());
    };
  }, [addMessage, setExecutionProgress, setIsExecuting]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Input validation
    const trimmedInput = input.trim();
    if (!trimmedInput) {
      return;
    }

    if (trimmedInput.length > 2000) {
      const errorMessage: ChatMessage = {
        id: `error-${Date.now()}`,
        role: "assistant",
        content: "入力が長すぎます。2000文字以内にしてください。",
        timestamp: new Date().toISOString(),
        metadata: {
          messageType: "error",
        },
      };
      addMessage(errorMessage);
      return;
    }

    if (isGenerating || isExecuting || !data) {
      return;
    }

    const userPrompt = trimmedInput;
    setInput("");

    // Add user message
    const userMessage: ChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: userPrompt,
      timestamp: new Date().toISOString(),
    };
    addMessage(userMessage);

    setIsGenerating(true);

    try {
      // Get first 5 rows for column analysis
      const sampleRows = data.rows.slice(0, 5).map((row) => [...row]);

      // Generate script
      const generateResponse = (await invoke("generate_script", {
        prompt: userPrompt,
        csvContext: {
          csvPath: currentFilePath || undefined,
          headers: data.headers,
          rowCount: data.rows.length,
          selectedRange: null,
          filterState: null,
          sortState: null,
          columnInfo: null,
        },
        sampleRows: sampleRows,
      })) as any;

      // Normalize script (Rust now returns camelCase via serde)
      const script: Script = normalizeScript(generateResponse.script) || {
        id: generateResponse.script.id,
        content: generateResponse.script.content,
        scriptType: (generateResponse.script.scriptType ?? generateResponse.script.script_type) as
          | "analysis"
          | "transformation",
        generatedAt: generateResponse.script.generatedAt ?? generateResponse.script.generated_at ?? new Date().toISOString(),
        userPrompt: generateResponse.script.userPrompt ?? generateResponse.script.user_prompt ?? "",
        executionState: "pending",
      };

      // Add assistant message with script
      const scriptType = generateResponse.scriptType || generateResponse.script_type;
      const assistantMessage: ChatMessage = {
        id: `assistant-${Date.now()}`,
        role: "assistant",
        content:
          scriptType === "transformation"
            ? "変換スクリプトを作成しました。内容を確認して実行してください。"
            : "分析スクリプトを作成しました。このまま実行します。",
        timestamp: new Date().toISOString(),
        script,
        metadata: {
          messageType:
            scriptType === "transformation" ? "transformation" : "analysis",
        },
      };
      addMessage(assistantMessage);

      // Script has been generated, stop loading indicator
      setIsGenerating(false);

      // Auto-execute analysis scripts
      if (scriptType === "analysis") {
        await handleExecuteScript(script, false);
      } else {
        // For transformation, set pending script
        useChatStore.getState().setPendingScript(script);
      }
    } catch (error) {
      console.error("Failed to generate script:", error);

      // Improve error message based on error type
      let errorMessageText = "スクリプトを作成できませんでした。";
      if (error instanceof Error) {
        const errorStr = error.message.toLowerCase();
        if (errorStr.includes("api key") || errorStr.includes("authentication")) {
          errorMessageText += "API キーの設定を確認してください。";
        } else if (errorStr.includes("network") || errorStr.includes("fetch")) {
          errorMessageText += "インターネット接続を確認してください。";
        } else if (errorStr.includes("timeout")) {
          errorMessageText += "時間切れになりました。もう一度お試しください。";
        } else if (errorStr.includes("rate limit")) {
          errorMessageText += "利用回数の上限に達しました。少し待ってからお試しください。";
        } else {
          errorMessageText += error.message;
        }
      } else {
        errorMessageText += String(error);
      }

      const errorMessage: ChatMessage = {
        id: `error-${Date.now()}`,
        role: "assistant",
        content: errorMessageText,
        timestamp: new Date().toISOString(),
        metadata: {
          messageType: "error",
        },
      };
      addMessage(errorMessage);
      setIsGenerating(false);
    }
  };

  const handleExecuteScript = async (script: Script, approval: boolean) => {
    if (!data) return;

    setIsExecuting(true);
    useChatStore.getState().setPendingScript(null);

    try {
      console.log("[ChatPanel] Starting script execution, script id:", script.id);
      let executeResponse: any;
      try {
        executeResponse = (await invoke("execute_script", {
          script: {
            id: script.id,
            content: script.content,
            scriptType: script.scriptType ?? "analysis",
            generatedAt: script.generatedAt ?? new Date().toISOString(),
            userPrompt: script.userPrompt ?? "",
            executionState: script.executionState ?? "pending",
            executionResult: script.executionResult
              ? {
                  executionId: script.executionResult.executionId,
                  startedAt: script.executionResult.startedAt,
                  completedAt: script.executionResult.completedAt,
                  result: script.executionResult.result,
                  error: script.executionResult.error,
                }
              : null,
          },
          approval,
          csvData: {
            headers: data.headers,
            rows: data.rows,
          },
        })) as any;
        console.log("[ChatPanel] invoke completed successfully");
        console.log("[ChatPanel] executeResponse type:", typeof executeResponse);
        console.log("[ChatPanel] executeResponse keys:", executeResponse ? Object.keys(executeResponse) : "null");
      } catch (invokeError) {
        console.error("[ChatPanel] invoke failed with error:", invokeError);
        console.error("[ChatPanel] invoke error type:", typeof invokeError);
        console.error("[ChatPanel] invoke error details:", JSON.stringify(invokeError, null, 2));
        // Re-throw to be caught by outer catch block
        throw invokeError;
      }

      console.log(
        "[ChatPanel] executeResponse received:",
        executeResponse ? "exists" : "null/undefined"
      );
      console.log("[ChatPanel] executeResponse:", JSON.stringify(executeResponse, null, 2));
      console.log("[ChatPanel] result type:", executeResponse?.result?.type);
      console.log("[ChatPanel] result:", executeResponse?.result);
      console.log("[ChatPanel] result type check:", executeResponse?.result?.type === "error");
      console.log("[ChatPanel] changes:", executeResponse?.changes);
      console.log("[ChatPanel] changes length:", executeResponse?.changes?.length);

      // Check if result is an error FIRST, before updating state
      if (!executeResponse) {
        console.error("[ChatPanel] executeResponse is null/undefined");
        setIsExecuting(false);
        throw new Error("No response from script execution");
      }

      if (!executeResponse.result) {
        console.error("[ChatPanel] executeResponse.result is null/undefined");
        setIsExecuting(false);
        throw new Error("No result in script execution response");
      }

      // Check for error result type - use type guard
      const result = executeResponse.result;
      const isError = result && "type" in result && result.type === "error";

      console.log(
        "[ChatPanel] isError check:",
        isError,
        "result type:",
        result?.type,
        "full result:",
        JSON.stringify(result, null, 2)
      );

      if (isError && result && "message" in result) {
        console.log("[ChatPanel] Error detected in result, message:", result.message);
        console.log("[ChatPanel] Error detected, attempting auto-fix");
        const errorMessage =
          (result as { type: "error"; message: string }).message || "スクリプトの実行に失敗しました。";

        // Try to auto-fix the script (max 2 retries)
        const retryCount = script.executionResult?.retryCount || 0;
        if (retryCount < 2) {
          try {
            console.log(`[ChatPanel] Attempting auto-fix (attempt ${retryCount + 1}/2)`);
            // Get first 5 rows for column analysis
            const sampleRows = data.rows.slice(0, 5).map((row) => [...row]);

            const fixResponse = (await invoke("fix_script", {
              originalPrompt: script.userPrompt || input,
              originalScript: {
                id: script.id,
                content: script.content,
                scriptType: script.scriptType ?? "analysis",
                generatedAt: script.generatedAt ?? new Date().toISOString(),
                userPrompt: script.userPrompt ?? "",
                executionState: script.executionState ?? "pending",
                executionResult: script.executionResult
                  ? {
                      executionId: script.executionResult.executionId,
                      startedAt: script.executionResult.startedAt,
                      completedAt: script.executionResult.completedAt,
                      result: script.executionResult.result,
                      error: script.executionResult.error,
                    }
                  : null,
              },
              errorMessage: errorMessage,
              csvContext: {
                csvPath: currentFilePath || undefined,
                headers: data.headers,
                rowCount: data.rows.length,
                selectedRange: null,
                filterState: null,
                sortState: null,
                columnInfo: null,
              },
              sampleRows: sampleRows,
            })) as any;

            // Normalize script from snake_case to camelCase for frontend
            const normalizedFixedScript = normalizeScript(fixResponse.script);
            const fixedScript: Script = normalizedFixedScript
              ? {
                  ...normalizedFixedScript,
                  id: `${script.id}-fixed-${retryCount + 1}`,
                  executionState: "pending",
                  executionResult: {
                    executionId: "",
                    startedAt: new Date().toISOString(),
                    result: { type: "error", message: "Retrying after fix" },
                    retryCount: retryCount + 1,
                  },
                }
              : {
                  id: `${script.id}-fixed-${retryCount + 1}`,
                  content: fixResponse.script.content,
                  scriptType: (fixResponse.script.scriptType ?? fixResponse.script.script_type ?? "analysis") as
                    | "analysis"
                    | "transformation",
                  generatedAt: fixResponse.script.generatedAt ?? fixResponse.script.generated_at ?? new Date().toISOString(),
                  userPrompt: fixResponse.script.userPrompt ?? fixResponse.script.user_prompt ?? "",
                  executionState: "pending",
                  executionResult: {
                    executionId: "",
                    startedAt: new Date().toISOString(),
                    result: { type: "error", message: "Retrying after fix" },
                    retryCount: retryCount + 1,
                  },
                };

            // Add message about auto-fix attempt
            const fixMessage: ChatMessage = {
              id: `fix-attempt-${Date.now()}`,
              role: "assistant",
              content: `実行に失敗したため、スクリプトを自動で直しています（${retryCount + 1}/2回目）…`,
              timestamp: new Date().toISOString(),
              metadata: {
                messageType: "error",
              },
            };
            addMessage(fixMessage);

            // Retry execution with fixed script
            await handleExecuteScript(fixedScript, approval);
            return;
          } catch (fixError) {
            console.error("[ChatPanel] Auto-fix failed:", fixError);
            // Fall through to show error message
          }
        }

        // Show error message if auto-fix failed or max retries reached
        console.log("[ChatPanel] Showing error message to user, errorMessage:", errorMessage);
        const errorMessageObj: ChatMessage = {
          id: `error-${Date.now()}`,
          role: "assistant",
          content:
            retryCount >= 2
              ? `${errorMessage}\n\nAuto-fix attempts exhausted. Please try regenerating the script with a more specific prompt.`
              : errorMessage,
          timestamp: new Date().toISOString(),
          metadata: {
            messageType: "error",
            data: result,
          },
        };
        console.log("[ChatPanel] Error message object:", JSON.stringify(errorMessageObj, null, 2));
        addMessage(errorMessageObj);
        console.log(
          "[ChatPanel] Error message added to chat, current messages count:",
          messages.length
        );
        // Force scroll to bottom to show error message
        setTimeout(() => scrollToBottom(), 100);

        // Update script execution state to failed
        const scriptMessageIndex = messages.findIndex((m) => m.script?.id === script.id);
        if (scriptMessageIndex >= 0) {
          const updatedMessages = [...messages];
          const failedScript: Script = {
            ...script,
            executionState: "failed",
            executionResult: {
              executionId: executeResponse.executionId,
              startedAt: new Date().toISOString(),
              error: errorMessage,
              result: result,
              retryCount,
            },
          };
          updatedMessages[scriptMessageIndex] = {
            ...updatedMessages[scriptMessageIndex],
            script: failedScript,
          };
          useChatStore.getState().setMessages(updatedMessages);
        }
        setIsExecuting(false);
        return;
      }

      // Update script execution state for successful execution
      const updatedScript: Script = {
        ...script,
        executionState: "completed",
        executionResult: {
          executionId: executeResponse.executionId,
          startedAt: new Date().toISOString(),
          completedAt: new Date().toISOString(),
          result: executeResponse.result,
        },
      };

      // Add result message for successful execution
      // Double-check that result is not an error
      const successResult = executeResponse.result;
      if (successResult && "type" in successResult && successResult.type === "error") {
        console.error("[ChatPanel] Unexpected error in success path:", successResult);
        setIsExecuting(false);
        return;
      }

      // Type guard for analysis result
      const isAnalysis =
        successResult && "type" in successResult && successResult.type === "analysis";
      const isTransformation =
        successResult && "type" in successResult && successResult.type === "transformation";

      // Apply transformation changes to CSV data if this is a transformation
      console.log("[ChatPanel] Checking transformation conditions:");
      console.log("  - isTransformation:", isTransformation);
      console.log("  - executeResponse.changes exists:", !!executeResponse.changes);
      console.log("  - executeResponse.changes length:", executeResponse.changes?.length);
      console.log("  - executeResponse.unifiedChanges exists:", !!(executeResponse as any).unifiedChanges);
      console.log("  - executeResponse.unifiedChanges length:", (executeResponse as any).unifiedChanges?.length);

      // Helper function to apply unified changes
      const applyUnifiedChanges = (currentData: any, changes: Change[]) => {
        let newData = {
          ...currentData,
          headers: [...currentData.headers],
          rows: currentData.rows.map((row: string[]) => [...row]),
        };

        let appliedCount = 0;
        changes.forEach((change: Change) => {
          switch (change.type) {
            case 'cell':
              if (newData.rows[change.rowIndex] && change.columnIndex < newData.rows[change.rowIndex].length) {
                newData.rows[change.rowIndex][change.columnIndex] = change.newValue;
                appliedCount++;
                if (appliedCount <= 3) {
                  console.log(`[ChatPanel] Applied cell change: row=${change.rowIndex}, col=${change.columnIndex}, "${change.oldValue}" → "${change.newValue}"`);
                }
              }
              break;

            case 'add_column': {
              const insertIdx = change.position === 'before' ? change.columnIndex : change.columnIndex + 1;
              newData.headers.splice(insertIdx, 0, change.columnName);
              newData.rows.forEach((row: string[]) => {
                row.splice(insertIdx, 0, change.defaultValue || '');
              });
              appliedCount++;
              console.log(`[ChatPanel] Added column "${change.columnName}" at index ${insertIdx}`);
              break;
            }

            case 'remove_column':
              newData.headers.splice(change.columnIndex, 1);
              newData.rows.forEach((row: string[]) => {
                row.splice(change.columnIndex, 1);
              });
              appliedCount++;
              console.log(`[ChatPanel] Removed column "${change.columnName}" at index ${change.columnIndex}`);
              break;

            case 'rename_column':
              newData.headers[change.columnIndex] = change.newName;
              appliedCount++;
              console.log(`[ChatPanel] Renamed column "${change.oldName}" → "${change.newName}"`);
              break;

            case 'add_row': {
              const insertIdx = change.position === 'before' ? change.rowIndex : change.rowIndex + 1;
              const newRow = change.rowData || new Array(newData.headers.length).fill('');
              newData.rows.splice(insertIdx, 0, newRow);
              appliedCount++;
              console.log(`[ChatPanel] Added row at index ${insertIdx}`);
              break;
            }

            case 'remove_row':
              newData.rows.splice(change.rowIndex, 1);
              appliedCount++;
              console.log(`[ChatPanel] Removed row at index ${change.rowIndex}`);
              break;

            default:
              console.warn(`[ChatPanel] Unknown change type:`, change);
          }
        });

        console.log(`[ChatPanel] Applied ${appliedCount} out of ${changes.length} unified changes`);
        return newData;
      };

      if (isTransformation) {
        const currentData = useCsvStore.getState().data;
        console.log("[ChatPanel] Current data exists:", !!currentData);
        console.log("[ChatPanel] Current data rows:", currentData?.rows.length);

        if (currentData) {
          // Check for unified changes first (new format)
          if ((executeResponse as any).unifiedChanges && (executeResponse as any).unifiedChanges.length > 0) {
            console.log("[ChatPanel] Applying unified changes:", (executeResponse as any).unifiedChanges.length);
            const newData = applyUnifiedChanges(currentData, (executeResponse as any).unifiedChanges);
            useCsvStore.getState().replaceAll(newData, "AI で変換");
            console.log("[ChatPanel] Unified transformation changes applied successfully");
          }
          // Fall back to legacy format
          else if (executeResponse.changes && executeResponse.changes.length > 0) {
            console.log("[ChatPanel] Applying legacy transformation changes:", executeResponse.changes.length);

            const newData = {
              ...currentData,
              rows: currentData.rows.map(row => [...row])
            };

            let appliedCount = 0;
            executeResponse.changes.forEach((change: DataChange) => {
              const { rowIndex, columnIndex, newValue } = change;

              if (newData.rows[rowIndex] && columnIndex < newData.rows[rowIndex].length) {
                newData.rows[rowIndex][columnIndex] = newValue;
                appliedCount++;
              }
            });

            console.log(`[ChatPanel] Applied ${appliedCount} out of ${executeResponse.changes.length} changes`);
            useCsvStore.getState().replaceAll(newData, "AI で変換");
            console.log("[ChatPanel] Legacy transformation changes applied successfully");
          } else {
            console.log("[ChatPanel] No changes to apply");
          }
        } else {
          console.warn("[ChatPanel] No data available to apply transformation");
        }
      } else {
        console.log("[ChatPanel] Skipping transformation application - not a transformation");
      }

      // Handle summary - it might be a string, object, or array
      let content = "変換が終わりました。";
      if (isAnalysis && "summary" in successResult) {
        const summaryValue = (successResult as { type: "analysis"; summary: any; details: any })
          .summary;
        if (typeof summaryValue === "string") {
          content = summaryValue;
        } else if (typeof summaryValue === "object" && summaryValue !== null) {
          // Convert object/array to formatted string
          content = JSON.stringify(summaryValue, null, 2);
        } else {
          content = String(summaryValue);
        }
      } else if (isTransformation) {
        // For transformations, show the number of changes applied
        const changeCount = (executeResponse as any).unifiedChanges?.length || executeResponse.changes?.length || 0;
        content = `変換が終わりました。${changeCount}件の変更を表に反映しました。`;
      }

      console.log(
        "[ChatPanel] Creating result message, content:",
        content,
        "isAnalysis:",
        isAnalysis
      );

      // Remove progress message before adding result
      const currentMessagesBeforeResult = useChatStore.getState().messages;
      const progressMessageId = `progress-${executeResponse.executionId}`;
      const filteredMessages = currentMessagesBeforeResult.filter((m) => m.id !== progressMessageId);
      if (filteredMessages.length < currentMessagesBeforeResult.length) {
        console.log("[ChatPanel] Removed progress message:", progressMessageId);
        useChatStore.getState().setMessages(filteredMessages);
      }

      const resultMessage: ChatMessage = {
        id: `result-${Date.now()}`,
        role: "assistant",
        content,
        timestamp: new Date().toISOString(),
        metadata: {
          messageType: isAnalysis ? "analysis" : "transformation",
          data: successResult,
        },
      };
      console.log("[ChatPanel] Result message created:", JSON.stringify(resultMessage, null, 2));
      console.log("[ChatPanel] Calling addMessage with:", resultMessage.id);
      addMessage(resultMessage);
      console.log("[ChatPanel] Result message added to chat");

      // Force scroll to bottom to show result
      setTimeout(() => {
        scrollToBottom();
        console.log("[ChatPanel] Scrolled to bottom");
      }, 100);

      // Update script in previous message
      // Get latest messages from store to ensure we have the most recent state
      const currentMessages = useChatStore.getState().messages;
      const scriptMessageIndex = currentMessages.findIndex((m) => m.script?.id === script.id);
      if (scriptMessageIndex >= 0) {
        const updatedMessages = [...currentMessages];
        updatedMessages[scriptMessageIndex] = {
          ...updatedMessages[scriptMessageIndex],
          script: updatedScript,
        };
        useChatStore.getState().setMessages(updatedMessages);
      }

      // Save chat history (with error recovery)
      try {
        await saveChatHistory();
      } catch (error) {
        console.error("Failed to save chat history:", error);
        // Don't show error to user for history save failures
        // History will be saved on next successful operation
      }

      // Mark execution as complete after successful result processing
      setIsExecuting(false);
      setExecutionProgress(null);
    } catch (error) {
      console.error("[ChatPanel] Failed to execute script:", error);
      console.error("[ChatPanel] Error details:", JSON.stringify(error, null, 2));

      // Improve error message based on error type
      let errorMessageText = "スクリプトの実行に失敗しました。";
      if (error instanceof Error) {
        const errorStr = error.message.toLowerCase();
        console.log("[ChatPanel] Error message:", error.message);
        if (errorStr.includes("security") || errorStr.includes("validation")) {
          errorMessageText +=
            "安全でない可能性のある処理が含まれていたため、実行を止めました。";
        } else if (errorStr.includes("python") || errorStr.includes("syntax")) {
          errorMessageText += "スクリプトの構文に誤りがあります。内容を確認してください。";
        } else if (errorStr.includes("timeout") || errorStr.includes("cancelled")) {
          errorMessageText += "実行が中止されたか、時間切れになりました。";
        } else if (errorStr.includes("permission") || errorStr.includes("access")) {
          errorMessageText +=
            "許可されていない場所にアクセスしようとしたため、実行できませんでした。";
        } else {
          errorMessageText += error.message;
        }
      } else if (typeof error === "string") {
        errorMessageText += error;
      } else {
        errorMessageText += String(error);
      }

      console.log("[ChatPanel] Showing error message:", errorMessageText);

      // Remove progress message before adding error
      const currentMessagesBeforeError = useChatStore.getState().messages;
      const progressMessagesToRemove = currentMessagesBeforeError.filter((m) =>
        m.id.startsWith('progress-') && m.metadata?.messageType === 'progress'
      );
      if (progressMessagesToRemove.length > 0) {
        const filteredMessages = currentMessagesBeforeError.filter((m) =>
          !m.id.startsWith('progress-') || m.metadata?.messageType !== 'progress'
        );
        console.log("[ChatPanel] Removed progress messages:", progressMessagesToRemove.length);
        useChatStore.getState().setMessages(filteredMessages);
      }

      const errorMessage: ChatMessage = {
        id: `error-${Date.now()}`,
        role: "assistant",
        content: errorMessageText,
        timestamp: new Date().toISOString(),
        metadata: {
          messageType: "error",
        },
      };
      addMessage(errorMessage);
      console.log("[ChatPanel] Error message added to chat");
      // Force scroll to bottom to show error message
      setTimeout(() => scrollToBottom(), 100);

      // Update script execution state to failed
      // Get latest messages from store to ensure we have the most recent state
      const currentMessages = useChatStore.getState().messages;
      const scriptMessageIndex = currentMessages.findIndex((m) => m.script?.id === script.id);
      if (scriptMessageIndex >= 0) {
        const updatedMessages = [...currentMessages];
        const failedScript: Script = {
          ...script,
          executionState: "failed",
          executionResult: {
            executionId: script.id,
            startedAt: new Date().toISOString(),
            error: errorMessageText,
            result: { type: "error", message: errorMessageText },
          },
        };
        updatedMessages[scriptMessageIndex] = {
          ...updatedMessages[scriptMessageIndex],
          script: failedScript,
        };
        useChatStore.getState().setMessages(updatedMessages);
      }
    } finally {
      setIsExecuting(false);
      setExecutionProgress(null);
    }
  };

  const pendingScript = useChatStore((state) => state.pendingScript);
  const currentHistory = useChatStore((state) => state.currentHistory);

  // Memoize message count for performance
  const messageCount = useMemo(() => messages.length, [messages.length]);

  // Save chat history
  const saveChatHistory = async () => {
    if (!currentFilePath) return;

    const currentMessages = useChatStore.getState().messages;
    const history: ChatHistory = currentHistory || {
      csvPath: currentFilePath,
      messages: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const updatedHistory: ChatHistory = {
      ...history,
      messages: currentMessages,
      updatedAt: new Date().toISOString(),
    };

    try {
      // All fields are now camelCase on Rust side (via #[serde(rename_all = "camelCase")])
      const historyToSave = {
        csvPath: updatedHistory.csvPath,
        messages: updatedHistory.messages.map((msg) => ({
          id: msg.id,
          role: msg.role,
          content: msg.content,
          timestamp: msg.timestamp,
          script: msg.script
            ? {
                id: msg.script.id,
                content: msg.script.content,
                scriptType: msg.script.scriptType,
                generatedAt: msg.script.generatedAt,
                userPrompt: msg.script.userPrompt,
                executionState: msg.script.executionState,
                executionResult: msg.script.executionResult
                  ? {
                      executionId: msg.script.executionResult.executionId,
                      startedAt: msg.script.executionResult.startedAt,
                      completedAt: msg.script.executionResult.completedAt,
                      result: msg.script.executionResult.result,
                      error: msg.script.executionResult.error,
                    }
                  : null,
              }
            : null,
          metadata: {
            messageType: msg.metadata?.messageType,
            data: msg.metadata?.data,
          },
        })),
        createdAt: updatedHistory.createdAt,
        updatedAt: updatedHistory.updatedAt,
      };

      await invoke("save_chat_history", {
        csvPath: currentFilePath,
        history: historyToSave,
      });
      setCurrentHistory(updatedHistory);
    } catch (error) {
      console.error("Failed to save chat history:", error);
    }
  };

  // Save chat history when messages change (with error recovery)
  useEffect(() => {
    if (messages.length > 0 && currentFilePath) {
      // Debounce save to avoid too frequent saves
      const timeoutId = setTimeout(async () => {
        try {
          await saveChatHistory();
        } catch (error) {
          console.error("Failed to save chat history:", error);
          // Silently retry on next change
        }
      }, 1000);

      return () => clearTimeout(timeoutId);
    }
  }, [messages, currentFilePath]);

  return (
    <div className="h-full w-full flex flex-col overflow-hidden bg-background">
      {/* Header */}
      <div className="flex-shrink-0 border-b px-4 py-3 bg-background">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bot className="w-4 h-4" />
            <div className="text-sm font-semibold">AI Assistant</div>
          </div>
          {onClose && (
            <Button variant="ghost" size="sm" onClick={onClose} className="h-6 w-6 p-0">
              <X className="w-4 h-4" />
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground mt-1">
          データについて質問したり、変換を頼んだりできます
        </p>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 min-w-0" ref={scrollRef}>
        {messageCount === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-center p-4">
            <Bot className="w-12 h-12 text-muted-foreground mb-3" />
            <h3 className="font-medium mb-2">やりたいことを文章で頼めます</h3>
            <p className="text-sm text-muted-foreground mb-4 max-w-sm">
              たとえば、次のように頼めます。
            </p>
            <div className="space-y-2 text-xs text-left">
              <Badge variant="secondary" className="block">
                「売上の列を集計して」
              </Badge>
              <Badge variant="secondary" className="block">
                「重複した行を探して」
              </Badge>
              <Badge variant="secondary" className="block">
                「日付を YYYY-MM-DD にそろえて」
              </Badge>
              <Badge variant="secondary" className="block">
                「空欄を平均値で埋めて」
              </Badge>
            </div>
          </div>
        )}

        {messages.map((message) => (
          <ChatMessageComponent key={message.id} message={message} />
        ))}

        {/* Progress indicator */}
        {executionProgress && (
          <div className="mb-4">
            <ProgressIndicator progress={executionProgress} />
          </div>
        )}

        {/* Generating indicator */}
        {isGenerating && (
          <div className="flex items-center gap-2 text-muted-foreground text-sm p-3 bg-muted/50 rounded-lg">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>スクリプトを作成しています…</span>
          </div>
        )}

        {/* Executing indicator */}
        {isExecuting && !executionProgress && (
          <div className="flex items-center gap-2 text-muted-foreground text-sm p-3 bg-muted/50 rounded-lg">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>スクリプトを実行しています…</span>
          </div>
        )}
      </div>

      {/* Approval buttons for transformation */}
      {pendingScript && (
        <div className="flex-shrink-0 border-t p-3 bg-muted/50">
          <div className="flex gap-2">
            <Button
              onClick={() => handleExecuteScript(pendingScript, true)}
              disabled={isExecuting}
              className="flex-1"
              size="sm"
            >
              承認して実行
            </Button>
            <Button
              onClick={() => useChatStore.getState().setPendingScript(null)}
              disabled={isExecuting}
              variant="outline"
              size="sm"
            >
              キャンセル
            </Button>
          </div>
        </div>
      )}

      {/* Input */}
      <div className="flex-shrink-0 border-t p-3">
        <form onSubmit={handleSubmit} className="flex gap-2">
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              data ? "例: 重複した行を探して" : "先に CSV ファイルを開いてください"
            }
            disabled={isGenerating || isExecuting || !data}
            className="flex-1"
          />
          <Button
            type="submit"
            disabled={isGenerating || isExecuting || !input.trim() || !data}
            className="h-10"
          >
            <Send className="w-4 h-4" />
          </Button>
        </form>
      </div>
    </div>
  );
}
