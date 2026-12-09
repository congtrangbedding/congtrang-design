
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "_ExpertRuleToProductLine": {
                  Row: {
                    "A": string,"B": string
                  }
                  ComputedFields: never
                  Insert: {
                    "A": string,"B": string
                  }
                  Update: {
                    "A"?: string,"B"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "_ExpertRuleToProductLine_A_fkey"
      columns: ["A"]
isOneToOne: false
      referencedRelation: "ExpertRule"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "_ExpertRuleToProductLine_B_fkey"
      columns: ["B"]
isOneToOne: false
      referencedRelation: "ProductLine"
      referencedColumns: ["id"]
    }
                  ]
                },"_RuleSourceEvaluations": {
                  Row: {
                    "A": string,"B": string
                  }
                  ComputedFields: never
                  Insert: {
                    "A": string,"B": string
                  }
                  Update: {
                    "A"?: string,"B"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "_RuleSourceEvaluations_A_fkey"
      columns: ["A"]
isOneToOne: false
      referencedRelation: "ExpertEvaluation"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "_RuleSourceEvaluations_B_fkey"
      columns: ["B"]
isOneToOne: false
      referencedRelation: "ExpertRule"
      referencedColumns: ["id"]
    }
                  ]
                },"AiUsageLog": {
                  Row: {
                    "actualCostVnd": number | null,"chargeAssumed": boolean,"completedAt": string | null,"costStatus": Database["public"]['Enums']["CostStatus"],"createdAt": string,"createdBy": string | null,"errorCode": string | null,"errorMessage": string | null,"estimatedCostVnd": number,"id": string,"inputTokens": number | null,"model": string | null,"operation": string,"outputTokens": number | null,"projectId": string | null,"provider": Database["public"]['Enums']["AiProvider"],"requestKey": string,"status": Database["public"]['Enums']["UsageStatus"]
                  }
                  ComputedFields: never
                  Insert: {
                    "actualCostVnd"?: number | null,"chargeAssumed"?: boolean,"completedAt"?: string | null,"costStatus"?: Database["public"]['Enums']["CostStatus"],"createdAt"?: string,"createdBy"?: string | null,"errorCode"?: string | null,"errorMessage"?: string | null,"estimatedCostVnd"?: number,"id"?: string,"inputTokens"?: number | null,"model"?: string | null,"operation": string,"outputTokens"?: number | null,"projectId"?: string | null,"provider": Database["public"]['Enums']["AiProvider"],"requestKey": string,"status"?: Database["public"]['Enums']["UsageStatus"]
                  }
                  Update: {
                    "actualCostVnd"?: number | null,"chargeAssumed"?: boolean,"completedAt"?: string | null,"costStatus"?: Database["public"]['Enums']["CostStatus"],"createdAt"?: string,"createdBy"?: string | null,"errorCode"?: string | null,"errorMessage"?: string | null,"estimatedCostVnd"?: number,"id"?: string,"inputTokens"?: number | null,"model"?: string | null,"operation"?: string,"outputTokens"?: number | null,"projectId"?: string | null,"provider"?: Database["public"]['Enums']["AiProvider"],"requestKey"?: string,"status"?: Database["public"]['Enums']["UsageStatus"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "AiUsageLog_projectId_fkey"
      columns: ["projectId"]
isOneToOne: false
      referencedRelation: "DesignProject"
      referencedColumns: ["id"]
    }
                  ]
                },"ApplicationSetting": {
                  Row: {
                    "key": string,"updatedAt": string,"value": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "key": string,"updatedAt"?: string,"value": NonNullable<Json>
                  }
                  Update: {
                    "key"?: string,"updatedAt"?: string,"value"?: NonNullable<Json>
                  }
                  Relationships: [
                    
                  ]
                },"AppMember": {
                  Row: {
                    "createdAt": string,"role": string,"userId": string
                  }
                  ComputedFields: never
                  Insert: {
                    "createdAt"?: string,"role"?: string,"userId": string
                  }
                  Update: {
                    "createdAt"?: string,"role"?: string,"userId"?: string
                  }
                  Relationships: [
                    
                  ]
                },"ArtworkAiEvaluation": {
                  Row: {
                    "aestheticScore": number | null,"artworkPlanId": string,"commercialScore": number | null,"confidence": Database["public"]['Enums']["Confidence"] | null,"createdAt": string,"createdBy": string | null,"criteria": NonNullable<Json>,"crossCheckKey": string | null,"id": string,"incompleteReason": string | null,"independent": boolean,"knowledgeContext": NonNullable<Json>,"mode": string,"model": string | null,"projectId": string,"provider": Database["public"]['Enums']["AiProvider"],"result": NonNullable<Json>,"rubricId": string | null,"rubricTotal": number | null,"rubricVersion": string | null,"sha256": string,"status": string,"usageLogId": string | null,"versionId": string
                  }
                  ComputedFields: never
                  Insert: {
                    "aestheticScore"?: number | null,"artworkPlanId": string,"commercialScore"?: number | null,"confidence"?: Database["public"]['Enums']["Confidence"] | null,"createdAt"?: string,"createdBy"?: string | null,"criteria"?: NonNullable<Json>,"crossCheckKey"?: string | null,"id"?: string,"incompleteReason"?: string | null,"independent"?: boolean,"knowledgeContext"?: NonNullable<Json>,"mode": string,"model"?: string | null,"projectId": string,"provider": Database["public"]['Enums']["AiProvider"],"result"?: NonNullable<Json>,"rubricId"?: string | null,"rubricTotal"?: number | null,"rubricVersion"?: string | null,"sha256": string,"status": string,"usageLogId"?: string | null,"versionId": string
                  }
                  Update: {
                    "aestheticScore"?: number | null,"artworkPlanId"?: string,"commercialScore"?: number | null,"confidence"?: Database["public"]['Enums']["Confidence"] | null,"createdAt"?: string,"createdBy"?: string | null,"criteria"?: NonNullable<Json>,"crossCheckKey"?: string | null,"id"?: string,"incompleteReason"?: string | null,"independent"?: boolean,"knowledgeContext"?: NonNullable<Json>,"mode"?: string,"model"?: string | null,"projectId"?: string,"provider"?: Database["public"]['Enums']["AiProvider"],"result"?: NonNullable<Json>,"rubricId"?: string | null,"rubricTotal"?: number | null,"rubricVersion"?: string | null,"sha256"?: string,"status"?: string,"usageLogId"?: string | null,"versionId"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ArtworkAiEvaluation_artworkPlanId_fkey"
      columns: ["artworkPlanId"]
isOneToOne: false
      referencedRelation: "ArtworkPlan"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkAiEvaluation_projectId_fkey"
      columns: ["projectId"]
isOneToOne: false
      referencedRelation: "DesignProject"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkAiEvaluation_rubricId_fkey"
      columns: ["rubricId"]
isOneToOne: false
      referencedRelation: "EvaluationRubric"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkAiEvaluation_usageLogId_fkey"
      columns: ["usageLogId"]
isOneToOne: false
      referencedRelation: "AiUsageLog"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkAiEvaluation_versionId_fkey"
      columns: ["versionId"]
isOneToOne: false
      referencedRelation: "ArtworkVersion"
      referencedColumns: ["id"]
    }
                  ]
                },"ArtworkApproval": {
                  Row: {
                    "aiEvaluationIds": (string)[],"approvedAt": string,"approvedBy": string,"artworkPlanId": string,"briefId": string,"candidateId": string,"founderEvaluationId": string,"humanCheckIds": (string)[],"id": string,"notes": string | null,"overrideReason": string | null,"printValidation": string,"projectId": string,"qcReportId": string,"qualityTarget": number,"requestKey": string,"revokedAt": string | null,"revokedBy": string | null,"revokeReason": string | null,"sha256": string,"status": string,"storageKey": string,"versionId": string
                  }
                  ComputedFields: never
                  Insert: {
                    "aiEvaluationIds"?: (string)[],"approvedAt"?: string,"approvedBy"?: string,"artworkPlanId": string,"briefId": string,"candidateId": string,"founderEvaluationId": string,"humanCheckIds"?: (string)[],"id"?: string,"notes"?: string | null,"overrideReason"?: string | null,"printValidation"?: string,"projectId": string,"qcReportId": string,"qualityTarget": number,"requestKey": string,"revokedAt"?: string | null,"revokedBy"?: string | null,"revokeReason"?: string | null,"sha256": string,"status"?: string,"storageKey": string,"versionId": string
                  }
                  Update: {
                    "aiEvaluationIds"?: (string)[],"approvedAt"?: string,"approvedBy"?: string,"artworkPlanId"?: string,"briefId"?: string,"candidateId"?: string,"founderEvaluationId"?: string,"humanCheckIds"?: (string)[],"id"?: string,"notes"?: string | null,"overrideReason"?: string | null,"printValidation"?: string,"projectId"?: string,"qcReportId"?: string,"qualityTarget"?: number,"requestKey"?: string,"revokedAt"?: string | null,"revokedBy"?: string | null,"revokeReason"?: string | null,"sha256"?: string,"status"?: string,"storageKey"?: string,"versionId"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ArtworkApproval_artworkPlanId_fkey"
      columns: ["artworkPlanId"]
isOneToOne: false
      referencedRelation: "ArtworkPlan"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkApproval_briefId_fkey"
      columns: ["briefId"]
isOneToOne: false
      referencedRelation: "DesignBrief"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkApproval_candidateId_fkey"
      columns: ["candidateId"]
isOneToOne: false
      referencedRelation: "ArtworkCandidate"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkApproval_founderEvaluationId_fkey"
      columns: ["founderEvaluationId"]
isOneToOne: false
      referencedRelation: "FounderArtworkEvaluation"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkApproval_projectId_fkey"
      columns: ["projectId"]
isOneToOne: false
      referencedRelation: "DesignProject"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkApproval_qcReportId_fkey"
      columns: ["qcReportId"]
isOneToOne: false
      referencedRelation: "ArtworkQcReport"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkApproval_versionId_fkey"
      columns: ["versionId"]
isOneToOne: false
      referencedRelation: "ArtworkVersion"
      referencedColumns: ["id"]
    }
                  ]
                },"ArtworkCandidate": {
                  Row: {
                    "artworkPlanId": string,"briefId": string,"code": string,"createdAt": string,"createdBy": string | null,"currentVersionId": string | null,"favorite": boolean,"id": string,"jobId": string | null,"projectId": string,"sourceModel": string | null,"sourceProvider": Database["public"]['Enums']["AiProvider"],"status": Database["public"]['Enums']["CandidateStatus"],"updatedAt": string
                  }
                  ComputedFields: never
                  Insert: {
                    "artworkPlanId": string,"briefId": string,"code": string,"createdAt"?: string,"createdBy"?: string | null,"currentVersionId"?: string | null,"favorite"?: boolean,"id"?: string,"jobId"?: string | null,"projectId": string,"sourceModel"?: string | null,"sourceProvider": Database["public"]['Enums']["AiProvider"],"status"?: Database["public"]['Enums']["CandidateStatus"],"updatedAt"?: string
                  }
                  Update: {
                    "artworkPlanId"?: string,"briefId"?: string,"code"?: string,"createdAt"?: string,"createdBy"?: string | null,"currentVersionId"?: string | null,"favorite"?: boolean,"id"?: string,"jobId"?: string | null,"projectId"?: string,"sourceModel"?: string | null,"sourceProvider"?: Database["public"]['Enums']["AiProvider"],"status"?: Database["public"]['Enums']["CandidateStatus"],"updatedAt"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ArtworkCandidate_artworkPlanId_fkey"
      columns: ["artworkPlanId"]
isOneToOne: false
      referencedRelation: "ArtworkPlan"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkCandidate_briefId_fkey"
      columns: ["briefId"]
isOneToOne: false
      referencedRelation: "DesignBrief"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkCandidate_currentVersionId_fkey"
      columns: ["currentVersionId"]
isOneToOne: false
      referencedRelation: "ArtworkVersion"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkCandidate_jobId_fkey"
      columns: ["jobId"]
isOneToOne: false
      referencedRelation: "ArtworkGenerationJob"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkCandidate_projectId_fkey"
      columns: ["projectId"]
isOneToOne: false
      referencedRelation: "DesignProject"
      referencedColumns: ["id"]
    }
                  ]
                },"ArtworkContextConfirmation": {
                  Row: {
                    "artworkPlanId": string,"briefId": string,"confirmedBy": string | null,"createdAt": string,"id": string,"projectId": string,"referenceIds": (string)[],"referenceVersionIds": (string)[],"snapshot": NonNullable<Json>,"typographyMode": Database["public"]['Enums']["TypographyMode"]
                  }
                  ComputedFields: never
                  Insert: {
                    "artworkPlanId": string,"briefId": string,"confirmedBy"?: string | null,"createdAt"?: string,"id"?: string,"projectId": string,"referenceIds"?: (string)[],"referenceVersionIds"?: (string)[],"snapshot": NonNullable<Json>,"typographyMode": Database["public"]['Enums']["TypographyMode"]
                  }
                  Update: {
                    "artworkPlanId"?: string,"briefId"?: string,"confirmedBy"?: string | null,"createdAt"?: string,"id"?: string,"projectId"?: string,"referenceIds"?: (string)[],"referenceVersionIds"?: (string)[],"snapshot"?: NonNullable<Json>,"typographyMode"?: Database["public"]['Enums']["TypographyMode"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "ArtworkContextConfirmation_artworkPlanId_fkey"
      columns: ["artworkPlanId"]
isOneToOne: false
      referencedRelation: "ArtworkPlan"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkContextConfirmation_briefId_fkey"
      columns: ["briefId"]
isOneToOne: false
      referencedRelation: "DesignBrief"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkContextConfirmation_projectId_fkey"
      columns: ["projectId"]
isOneToOne: false
      referencedRelation: "DesignProject"
      referencedColumns: ["id"]
    }
                  ]
                },"ArtworkExportEvent": {
                  Row: {
                    "collectionId": string | null,"createdAt": string,"createdBy": string | null,"errorMessage": string | null,"files": NonNullable<Json>,"id": string,"kind": string,"manifest": Json | null,"masterArtworkId": string | null,"profile": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "collectionId"?: string | null,"createdAt"?: string,"createdBy"?: string | null,"errorMessage"?: string | null,"files"?: NonNullable<Json>,"id"?: string,"kind": string,"manifest"?: Json | null,"masterArtworkId"?: string | null,"profile": string,"status": string
                  }
                  Update: {
                    "collectionId"?: string | null,"createdAt"?: string,"createdBy"?: string | null,"errorMessage"?: string | null,"files"?: NonNullable<Json>,"id"?: string,"kind"?: string,"manifest"?: Json | null,"masterArtworkId"?: string | null,"profile"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ArtworkExportEvent_collectionId_fkey"
      columns: ["collectionId"]
isOneToOne: false
      referencedRelation: "MasterCollection"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkExportEvent_masterArtworkId_fkey"
      columns: ["masterArtworkId"]
isOneToOne: false
      referencedRelation: "MasterArtwork"
      referencedColumns: ["id"]
    }
                  ]
                },"ArtworkGenerationAttempt": {
                  Row: {
                    "artworkPlanId": string,"baseVersionId": string | null,"completedAt": string | null,"createdAt": string,"durationMs": number | null,"errorCode": string | null,"errorMessage": string | null,"estimatedCostVnd": number,"id": string,"jobId": string,"model": string | null,"operation": string,"params": NonNullable<Json>,"possiblyCharged": boolean,"projectId": string,"promptSnapshot": string,"provider": Database["public"]['Enums']["AiProvider"],"providerRequestId": string | null,"recoveryRef": string | null,"referenceIds": (string)[],"resultVersionId": string | null,"retryOfAttemptId": string | null,"slot": number,"startedAt": string | null,"status": Database["public"]['Enums']["ArtworkAttemptStatus"],"usageLogId": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "artworkPlanId": string,"baseVersionId"?: string | null,"completedAt"?: string | null,"createdAt"?: string,"durationMs"?: number | null,"errorCode"?: string | null,"errorMessage"?: string | null,"estimatedCostVnd"?: number,"id"?: string,"jobId": string,"model"?: string | null,"operation": string,"params"?: NonNullable<Json>,"possiblyCharged"?: boolean,"projectId": string,"promptSnapshot": string,"provider": Database["public"]['Enums']["AiProvider"],"providerRequestId"?: string | null,"recoveryRef"?: string | null,"referenceIds"?: (string)[],"resultVersionId"?: string | null,"retryOfAttemptId"?: string | null,"slot": number,"startedAt"?: string | null,"status"?: Database["public"]['Enums']["ArtworkAttemptStatus"],"usageLogId"?: string | null
                  }
                  Update: {
                    "artworkPlanId"?: string,"baseVersionId"?: string | null,"completedAt"?: string | null,"createdAt"?: string,"durationMs"?: number | null,"errorCode"?: string | null,"errorMessage"?: string | null,"estimatedCostVnd"?: number,"id"?: string,"jobId"?: string,"model"?: string | null,"operation"?: string,"params"?: NonNullable<Json>,"possiblyCharged"?: boolean,"projectId"?: string,"promptSnapshot"?: string,"provider"?: Database["public"]['Enums']["AiProvider"],"providerRequestId"?: string | null,"recoveryRef"?: string | null,"referenceIds"?: (string)[],"resultVersionId"?: string | null,"retryOfAttemptId"?: string | null,"slot"?: number,"startedAt"?: string | null,"status"?: Database["public"]['Enums']["ArtworkAttemptStatus"],"usageLogId"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "ArtworkGenerationAttempt_artworkPlanId_fkey"
      columns: ["artworkPlanId"]
isOneToOne: false
      referencedRelation: "ArtworkPlan"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkGenerationAttempt_baseVersionId_fkey"
      columns: ["baseVersionId"]
isOneToOne: false
      referencedRelation: "ArtworkVersion"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkGenerationAttempt_jobId_fkey"
      columns: ["jobId"]
isOneToOne: false
      referencedRelation: "ArtworkGenerationJob"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkGenerationAttempt_projectId_fkey"
      columns: ["projectId"]
isOneToOne: false
      referencedRelation: "DesignProject"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkGenerationAttempt_resultVersionId_fkey"
      columns: ["resultVersionId"]
isOneToOne: false
      referencedRelation: "ArtworkVersion"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkGenerationAttempt_retryOfAttemptId_fkey"
      columns: ["retryOfAttemptId"]
isOneToOne: true
      referencedRelation: "ArtworkGenerationAttempt"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkGenerationAttempt_usageLogId_fkey"
      columns: ["usageLogId"]
isOneToOne: false
      referencedRelation: "AiUsageLog"
      referencedColumns: ["id"]
    }
                  ]
                },"ArtworkGenerationJob": {
                  Row: {
                    "artworkPlanId": string,"briefId": string,"completedAt": string | null,"confirmationId": string,"createdAt": string,"createdBy": string | null,"estimatedCostVnd": number,"id": string,"mode": Database["public"]['Enums']["ArtworkJobMode"],"projectId": string,"requestedCount": number,"requestKey": string,"settings": NonNullable<Json>,"status": Database["public"]['Enums']["ArtworkJobStatus"],"updatedAt": string
                  }
                  ComputedFields: never
                  Insert: {
                    "artworkPlanId": string,"briefId": string,"completedAt"?: string | null,"confirmationId": string,"createdAt"?: string,"createdBy"?: string | null,"estimatedCostVnd"?: number,"id"?: string,"mode": Database["public"]['Enums']["ArtworkJobMode"],"projectId": string,"requestedCount": number,"requestKey": string,"settings"?: NonNullable<Json>,"status"?: Database["public"]['Enums']["ArtworkJobStatus"],"updatedAt"?: string
                  }
                  Update: {
                    "artworkPlanId"?: string,"briefId"?: string,"completedAt"?: string | null,"confirmationId"?: string,"createdAt"?: string,"createdBy"?: string | null,"estimatedCostVnd"?: number,"id"?: string,"mode"?: Database["public"]['Enums']["ArtworkJobMode"],"projectId"?: string,"requestedCount"?: number,"requestKey"?: string,"settings"?: NonNullable<Json>,"status"?: Database["public"]['Enums']["ArtworkJobStatus"],"updatedAt"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ArtworkGenerationJob_artworkPlanId_fkey"
      columns: ["artworkPlanId"]
isOneToOne: false
      referencedRelation: "ArtworkPlan"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkGenerationJob_briefId_fkey"
      columns: ["briefId"]
isOneToOne: false
      referencedRelation: "DesignBrief"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkGenerationJob_confirmationId_fkey"
      columns: ["confirmationId"]
isOneToOne: false
      referencedRelation: "ArtworkContextConfirmation"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkGenerationJob_projectId_fkey"
      columns: ["projectId"]
isOneToOne: false
      referencedRelation: "DesignProject"
      referencedColumns: ["id"]
    }
                  ]
                },"ArtworkHumanCheck": {
                  Row: {
                    "checkKey": string,"createdAt": string,"createdBy": string | null,"id": string,"note": string | null,"observedText": string | null,"status": string,"versionId": string
                  }
                  ComputedFields: never
                  Insert: {
                    "checkKey": string,"createdAt"?: string,"createdBy"?: string | null,"id"?: string,"note"?: string | null,"observedText"?: string | null,"status": string,"versionId": string
                  }
                  Update: {
                    "checkKey"?: string,"createdAt"?: string,"createdBy"?: string | null,"id"?: string,"note"?: string | null,"observedText"?: string | null,"status"?: string,"versionId"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ArtworkHumanCheck_versionId_fkey"
      columns: ["versionId"]
isOneToOne: false
      referencedRelation: "ArtworkVersion"
      referencedColumns: ["id"]
    }
                  ]
                },"ArtworkPairwisePreference": {
                  Row: {
                    "blind": boolean,"createdAt": string,"createdBy": string | null,"id": string,"preference": string,"projectId": string,"reason": string,"versionAId": string,"versionBId": string
                  }
                  ComputedFields: never
                  Insert: {
                    "blind"?: boolean,"createdAt"?: string,"createdBy"?: string | null,"id"?: string,"preference": string,"projectId": string,"reason": string,"versionAId": string,"versionBId": string
                  }
                  Update: {
                    "blind"?: boolean,"createdAt"?: string,"createdBy"?: string | null,"id"?: string,"preference"?: string,"projectId"?: string,"reason"?: string,"versionAId"?: string,"versionBId"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ArtworkPairwisePreference_projectId_fkey"
      columns: ["projectId"]
isOneToOne: false
      referencedRelation: "DesignProject"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkPairwisePreference_versionAId_fkey"
      columns: ["versionAId"]
isOneToOne: false
      referencedRelation: "ArtworkVersion"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkPairwisePreference_versionBId_fkey"
      columns: ["versionBId"]
isOneToOne: false
      referencedRelation: "ArtworkVersion"
      referencedColumns: ["id"]
    }
                  ]
                },"ArtworkPlan": {
                  Row: {
                    "aspectRatio": string,"briefId": string,"createdAt": string,"designCode": string,"exactText": string,"heightCm": number,"id": string,"plan": NonNullable<Json>,"position": number,"projectId": string,"shape": Database["public"]['Enums']["ArtworkShape"],"widthCm": number
                  }
                  ComputedFields: never
                  Insert: {
                    "aspectRatio": string,"briefId": string,"createdAt"?: string,"designCode": string,"exactText": string,"heightCm": number,"id"?: string,"plan": NonNullable<Json>,"position": number,"projectId": string,"shape": Database["public"]['Enums']["ArtworkShape"],"widthCm": number
                  }
                  Update: {
                    "aspectRatio"?: string,"briefId"?: string,"createdAt"?: string,"designCode"?: string,"exactText"?: string,"heightCm"?: number,"id"?: string,"plan"?: NonNullable<Json>,"position"?: number,"projectId"?: string,"shape"?: Database["public"]['Enums']["ArtworkShape"],"widthCm"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "ArtworkPlan_briefId_fkey"
      columns: ["briefId"]
isOneToOne: false
      referencedRelation: "DesignBrief"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkPlan_projectId_fkey"
      columns: ["projectId"]
isOneToOne: false
      referencedRelation: "DesignProject"
      referencedColumns: ["id"]
    }
                  ]
                },"ArtworkQcReport": {
                  Row: {
                    "artworkPlanId": string,"checks": NonNullable<Json>,"createdAt": string,"createdBy": string | null,"id": string,"projectId": string,"requirements": NonNullable<Json>,"sha256": string | null,"status": Database["public"]['Enums']["QcStatus"],"textMethod": string,"versionId": string
                  }
                  ComputedFields: never
                  Insert: {
                    "artworkPlanId": string,"checks": NonNullable<Json>,"createdAt"?: string,"createdBy"?: string | null,"id"?: string,"projectId": string,"requirements"?: NonNullable<Json>,"sha256"?: string | null,"status": Database["public"]['Enums']["QcStatus"],"textMethod": string,"versionId": string
                  }
                  Update: {
                    "artworkPlanId"?: string,"checks"?: NonNullable<Json>,"createdAt"?: string,"createdBy"?: string | null,"id"?: string,"projectId"?: string,"requirements"?: NonNullable<Json>,"sha256"?: string | null,"status"?: Database["public"]['Enums']["QcStatus"],"textMethod"?: string,"versionId"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ArtworkQcReport_artworkPlanId_fkey"
      columns: ["artworkPlanId"]
isOneToOne: false
      referencedRelation: "ArtworkPlan"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkQcReport_projectId_fkey"
      columns: ["projectId"]
isOneToOne: false
      referencedRelation: "DesignProject"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkQcReport_versionId_fkey"
      columns: ["versionId"]
isOneToOne: false
      referencedRelation: "ArtworkVersion"
      referencedColumns: ["id"]
    }
                  ]
                },"ArtworkRefinementRequest": {
                  Row: {
                    "baseVersionId": string,"candidateId": string,"createdAt": string,"createdBy": string | null,"id": string,"instructions": string,"jobId": string | null,"method": string,"provider": Database["public"]['Enums']["AiProvider"] | null,"resultVersionId": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "baseVersionId": string,"candidateId": string,"createdAt"?: string,"createdBy"?: string | null,"id"?: string,"instructions": string,"jobId"?: string | null,"method": string,"provider"?: Database["public"]['Enums']["AiProvider"] | null,"resultVersionId"?: string | null,"status"?: string
                  }
                  Update: {
                    "baseVersionId"?: string,"candidateId"?: string,"createdAt"?: string,"createdBy"?: string | null,"id"?: string,"instructions"?: string,"jobId"?: string | null,"method"?: string,"provider"?: Database["public"]['Enums']["AiProvider"] | null,"resultVersionId"?: string | null,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ArtworkRefinementRequest_baseVersionId_fkey"
      columns: ["baseVersionId"]
isOneToOne: false
      referencedRelation: "ArtworkVersion"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkRefinementRequest_candidateId_fkey"
      columns: ["candidateId"]
isOneToOne: false
      referencedRelation: "ArtworkCandidate"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkRefinementRequest_jobId_fkey"
      columns: ["jobId"]
isOneToOne: false
      referencedRelation: "ArtworkGenerationJob"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkRefinementRequest_resultVersionId_fkey"
      columns: ["resultVersionId"]
isOneToOne: false
      referencedRelation: "ArtworkVersion"
      referencedColumns: ["id"]
    }
                  ]
                },"ArtworkSelectionEvent": {
                  Row: {
                    "action": string,"blind": boolean,"candidateId": string,"createdAt": string,"createdBy": string | null,"id": string,"reason": string | null,"versionId": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"blind"?: boolean,"candidateId": string,"createdAt"?: string,"createdBy"?: string | null,"id"?: string,"reason"?: string | null,"versionId"?: string | null
                  }
                  Update: {
                    "action"?: string,"blind"?: boolean,"candidateId"?: string,"createdAt"?: string,"createdBy"?: string | null,"id"?: string,"reason"?: string | null,"versionId"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "ArtworkSelectionEvent_candidateId_fkey"
      columns: ["candidateId"]
isOneToOne: false
      referencedRelation: "ArtworkCandidate"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkSelectionEvent_versionId_fkey"
      columns: ["versionId"]
isOneToOne: false
      referencedRelation: "ArtworkVersion"
      referencedColumns: ["id"]
    }
                  ]
                },"ArtworkTechnicalCheck": {
                  Row: {
                    "checks": NonNullable<Json>,"createdAt": string,"id": string,"status": Database["public"]['Enums']["TechnicalCheckStatus"],"versionId": string
                  }
                  ComputedFields: never
                  Insert: {
                    "checks": NonNullable<Json>,"createdAt"?: string,"id"?: string,"status": Database["public"]['Enums']["TechnicalCheckStatus"],"versionId": string
                  }
                  Update: {
                    "checks"?: NonNullable<Json>,"createdAt"?: string,"id"?: string,"status"?: Database["public"]['Enums']["TechnicalCheckStatus"],"versionId"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ArtworkTechnicalCheck_versionId_fkey"
      columns: ["versionId"]
isOneToOne: true
      referencedRelation: "ArtworkVersion"
      referencedColumns: ["id"]
    }
                  ]
                },"ArtworkVersion": {
                  Row: {
                    "artworkPlanId": string,"attemptId": string | null,"candidateId": string,"createdAt": string,"createdBy": string | null,"derivation": Json | null,"externalSource": string | null,"fileSizeBytes": number,"height": number,"id": string,"instructions": string | null,"kind": Database["public"]['Enums']["ArtworkVersionKind"],"mimeType": string,"model": string | null,"notes": string | null,"parentVersionId": string | null,"previewKey": string,"previewSizeBytes": number,"projectId": string,"prompt": string | null,"provider": Database["public"]['Enums']["AiProvider"] | null,"refinementRequestId": string | null,"sha256": string,"storageKey": string,"versionNumber": number,"width": number
                  }
                  ComputedFields: never
                  Insert: {
                    "artworkPlanId": string,"attemptId"?: string | null,"candidateId": string,"createdAt"?: string,"createdBy"?: string | null,"derivation"?: Json | null,"externalSource"?: string | null,"fileSizeBytes": number,"height": number,"id"?: string,"instructions"?: string | null,"kind": Database["public"]['Enums']["ArtworkVersionKind"],"mimeType": string,"model"?: string | null,"notes"?: string | null,"parentVersionId"?: string | null,"previewKey": string,"previewSizeBytes": number,"projectId": string,"prompt"?: string | null,"provider"?: Database["public"]['Enums']["AiProvider"] | null,"refinementRequestId"?: string | null,"sha256": string,"storageKey": string,"versionNumber": number,"width": number
                  }
                  Update: {
                    "artworkPlanId"?: string,"attemptId"?: string | null,"candidateId"?: string,"createdAt"?: string,"createdBy"?: string | null,"derivation"?: Json | null,"externalSource"?: string | null,"fileSizeBytes"?: number,"height"?: number,"id"?: string,"instructions"?: string | null,"kind"?: Database["public"]['Enums']["ArtworkVersionKind"],"mimeType"?: string,"model"?: string | null,"notes"?: string | null,"parentVersionId"?: string | null,"previewKey"?: string,"previewSizeBytes"?: number,"projectId"?: string,"prompt"?: string | null,"provider"?: Database["public"]['Enums']["AiProvider"] | null,"refinementRequestId"?: string | null,"sha256"?: string,"storageKey"?: string,"versionNumber"?: number,"width"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "ArtworkVersion_artworkPlanId_fkey"
      columns: ["artworkPlanId"]
isOneToOne: false
      referencedRelation: "ArtworkPlan"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkVersion_attemptId_fkey"
      columns: ["attemptId"]
isOneToOne: false
      referencedRelation: "ArtworkGenerationAttempt"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkVersion_candidateId_fkey"
      columns: ["candidateId"]
isOneToOne: false
      referencedRelation: "ArtworkCandidate"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkVersion_parentVersionId_fkey"
      columns: ["parentVersionId"]
isOneToOne: false
      referencedRelation: "ArtworkVersion"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkVersion_projectId_fkey"
      columns: ["projectId"]
isOneToOne: false
      referencedRelation: "DesignProject"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ArtworkVersion_refinementRequestId_fkey"
      columns: ["refinementRequestId"]
isOneToOne: false
      referencedRelation: "ArtworkRefinementRequest"
      referencedColumns: ["id"]
    }
                  ]
                },"CollectionApproval": {
                  Row: {
                    "approvalIds": (string)[],"approvedAt": string,"approvedBy": string,"briefId": string,"checks": NonNullable<Json>,"id": string,"notes": string | null,"projectId": string,"requestKey": string,"revokedAt": string | null,"revokedBy": string | null,"revokeReason": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approvalIds": (string)[],"approvedAt"?: string,"approvedBy"?: string,"briefId": string,"checks": NonNullable<Json>,"id"?: string,"notes"?: string | null,"projectId": string,"requestKey": string,"revokedAt"?: string | null,"revokedBy"?: string | null,"revokeReason"?: string | null,"status"?: string
                  }
                  Update: {
                    "approvalIds"?: (string)[],"approvedAt"?: string,"approvedBy"?: string,"briefId"?: string,"checks"?: NonNullable<Json>,"id"?: string,"notes"?: string | null,"projectId"?: string,"requestKey"?: string,"revokedAt"?: string | null,"revokedBy"?: string | null,"revokeReason"?: string | null,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "CollectionApproval_briefId_fkey"
      columns: ["briefId"]
isOneToOne: false
      referencedRelation: "DesignBrief"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "CollectionApproval_projectId_fkey"
      columns: ["projectId"]
isOneToOne: false
      referencedRelation: "DesignProject"
      referencedColumns: ["id"]
    }
                  ]
                },"CommercialImagePack": {
                  Row: {
                    "compatibility": NonNullable<Json>,"coverImageId": string | null,"createdAt": string,"createdBy": string | null,"customTheme": string | null,"duplicatedFromId": string | null,"id": string,"isDefault": boolean,"materialCode": string,"name": string,"revision": number,"status": string,"themeCode": string,"updatedAt": string
                  }
                  ComputedFields: never
                  Insert: {
                    "compatibility"?: NonNullable<Json>,"coverImageId"?: string | null,"createdAt"?: string,"createdBy"?: string | null,"customTheme"?: string | null,"duplicatedFromId"?: string | null,"id"?: string,"isDefault"?: boolean,"materialCode": string,"name": string,"revision"?: number,"status"?: string,"themeCode": string,"updatedAt"?: string
                  }
                  Update: {
                    "compatibility"?: NonNullable<Json>,"coverImageId"?: string | null,"createdAt"?: string,"createdBy"?: string | null,"customTheme"?: string | null,"duplicatedFromId"?: string | null,"id"?: string,"isDefault"?: boolean,"materialCode"?: string,"name"?: string,"revision"?: number,"status"?: string,"themeCode"?: string,"updatedAt"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "CommercialImagePack_coverImageId_fkey"
      columns: ["coverImageId"]
isOneToOne: false
      referencedRelation: "CommercialImagePackImage"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "CommercialImagePack_duplicatedFromId_fkey"
      columns: ["duplicatedFromId"]
isOneToOne: false
      referencedRelation: "CommercialImagePack"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "CommercialImagePack_materialCode_fkey"
      columns: ["materialCode"]
isOneToOne: false
      referencedRelation: "MaterialProfile"
      referencedColumns: ["code"]
    }
                  ]
                },"CommercialImagePackImage": {
                  Row: {
                    "approvalStatus": string,"autoQc": NonNullable<Json>,"createdAt": string,"createdBy": string | null,"detectedSlot": string | null,"fileSizeBytes": number,"height": number,"id": string,"manualQc": NonNullable<Json>,"manualQcAt": string | null,"manualQcBy": string | null,"materialCode": string,"mimeType": string,"originalFilename": string | null,"packId": string,"previewKey": string,"reviewedAt": string | null,"reviewedBy": string | null,"reviewNote": string | null,"sha256": string,"standardKey": string | null,"storageKey": string,"thumbKey": string,"width": number
                  }
                  ComputedFields: never
                  Insert: {
                    "approvalStatus"?: string,"autoQc"?: NonNullable<Json>,"createdAt"?: string,"createdBy"?: string | null,"detectedSlot"?: string | null,"fileSizeBytes": number,"height": number,"id"?: string,"manualQc"?: NonNullable<Json>,"manualQcAt"?: string | null,"manualQcBy"?: string | null,"materialCode": string,"mimeType": string,"originalFilename"?: string | null,"packId": string,"previewKey": string,"reviewedAt"?: string | null,"reviewedBy"?: string | null,"reviewNote"?: string | null,"sha256": string,"standardKey"?: string | null,"storageKey": string,"thumbKey": string,"width": number
                  }
                  Update: {
                    "approvalStatus"?: string,"autoQc"?: NonNullable<Json>,"createdAt"?: string,"createdBy"?: string | null,"detectedSlot"?: string | null,"fileSizeBytes"?: number,"height"?: number,"id"?: string,"manualQc"?: NonNullable<Json>,"manualQcAt"?: string | null,"manualQcBy"?: string | null,"materialCode"?: string,"mimeType"?: string,"originalFilename"?: string | null,"packId"?: string,"previewKey"?: string,"reviewedAt"?: string | null,"reviewedBy"?: string | null,"reviewNote"?: string | null,"sha256"?: string,"standardKey"?: string | null,"storageKey"?: string,"thumbKey"?: string,"width"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "CommercialImagePackImage_materialCode_fkey"
      columns: ["materialCode"]
isOneToOne: false
      referencedRelation: "MaterialProfile"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "CommercialImagePackImage_packId_fkey"
      columns: ["packId"]
isOneToOne: false
      referencedRelation: "CommercialImagePack"
      referencedColumns: ["id"]
    }
                  ]
                },"CommercialImagePackSlot": {
                  Row: {
                    "copyApproval": string,"copyApprovedAt": string | null,"copyApprovedBy": string | null,"copyOverride": Json | null,"id": string,"imageId": string | null,"slotCode": string,"updatedAt": string,"versionId": string
                  }
                  ComputedFields: never
                  Insert: {
                    "copyApproval"?: string,"copyApprovedAt"?: string | null,"copyApprovedBy"?: string | null,"copyOverride"?: Json | null,"id"?: string,"imageId"?: string | null,"slotCode": string,"updatedAt"?: string,"versionId": string
                  }
                  Update: {
                    "copyApproval"?: string,"copyApprovedAt"?: string | null,"copyApprovedBy"?: string | null,"copyOverride"?: Json | null,"id"?: string,"imageId"?: string | null,"slotCode"?: string,"updatedAt"?: string,"versionId"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "CommercialImagePackSlot_imageId_fkey"
      columns: ["imageId"]
isOneToOne: false
      referencedRelation: "CommercialImagePackImage"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "CommercialImagePackSlot_versionId_fkey"
      columns: ["versionId"]
isOneToOne: false
      referencedRelation: "CommercialImagePackVersion"
      referencedColumns: ["id"]
    }
                  ]
                },"CommercialImagePackVersion": {
                  Row: {
                    "approvalNote": string | null,"approvedAt": string | null,"approvedBy": string | null,"basedOnVersionId": string | null,"createdAt": string,"createdBy": string | null,"id": string,"packId": string,"status": string,"versionNumber": number
                  }
                  ComputedFields: never
                  Insert: {
                    "approvalNote"?: string | null,"approvedAt"?: string | null,"approvedBy"?: string | null,"basedOnVersionId"?: string | null,"createdAt"?: string,"createdBy"?: string | null,"id"?: string,"packId": string,"status"?: string,"versionNumber": number
                  }
                  Update: {
                    "approvalNote"?: string | null,"approvedAt"?: string | null,"approvedBy"?: string | null,"basedOnVersionId"?: string | null,"createdAt"?: string,"createdBy"?: string | null,"id"?: string,"packId"?: string,"status"?: string,"versionNumber"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "CommercialImagePackVersion_basedOnVersionId_fkey"
      columns: ["basedOnVersionId"]
isOneToOne: false
      referencedRelation: "CommercialImagePackVersion"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "CommercialImagePackVersion_packId_fkey"
      columns: ["packId"]
isOneToOne: false
      referencedRelation: "CommercialImagePack"
      referencedColumns: ["id"]
    }
                  ]
                },"CommercialPackTemplate": {
                  Row: {
                    "basedOnId": string | null,"config": NonNullable<Json>,"createdAt": string,"createdBy": string | null,"id": string,"imageId": string,"mappingMode": string,"note": string | null,"renderCheck": string,"renderCheckedAt": string | null,"renderCheckedBy": string | null,"renderCheckNote": string | null,"schemaVersion": string,"sourceHeight": number,"sourceSha256": string,"sourceWidth": number,"testRenderKey": string | null,"versionNumber": number
                  }
                  ComputedFields: never
                  Insert: {
                    "basedOnId"?: string | null,"config": NonNullable<Json>,"createdAt"?: string,"createdBy"?: string | null,"id"?: string,"imageId": string,"mappingMode"?: string,"note"?: string | null,"renderCheck"?: string,"renderCheckedAt"?: string | null,"renderCheckedBy"?: string | null,"renderCheckNote"?: string | null,"schemaVersion": string,"sourceHeight": number,"sourceSha256": string,"sourceWidth": number,"testRenderKey"?: string | null,"versionNumber": number
                  }
                  Update: {
                    "basedOnId"?: string | null,"config"?: NonNullable<Json>,"createdAt"?: string,"createdBy"?: string | null,"id"?: string,"imageId"?: string,"mappingMode"?: string,"note"?: string | null,"renderCheck"?: string,"renderCheckedAt"?: string | null,"renderCheckedBy"?: string | null,"renderCheckNote"?: string | null,"schemaVersion"?: string,"sourceHeight"?: number,"sourceSha256"?: string,"sourceWidth"?: number,"testRenderKey"?: string | null,"versionNumber"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "CommercialPackTemplate_basedOnId_fkey"
      columns: ["basedOnId"]
isOneToOne: false
      referencedRelation: "CommercialPackTemplate"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "CommercialPackTemplate_imageId_fkey"
      columns: ["imageId"]
isOneToOne: false
      referencedRelation: "CommercialImagePackImage"
      referencedColumns: ["id"]
    }
                  ]
                },"CommercialProject": {
                  Row: {
                    "collectionName": string,"createdAt": string,"createdBy": string | null,"heightCm": number | null,"id": string,"inputMode": string,"materialCodes": (string)[],"productShape": string | null,"revision": number,"sizeNote": string | null,"sizes": NonNullable<Json>,"status": string,"theme": string | null,"themeConfirmedAt": string | null,"themeConfirmedBy": string | null,"themeDnaVersionId": string | null,"updatedAt": string,"widthCm": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "collectionName": string,"createdAt"?: string,"createdBy"?: string | null,"heightCm"?: number | null,"id"?: string,"inputMode"?: string,"materialCodes"?: (string)[],"productShape"?: string | null,"revision"?: number,"sizeNote"?: string | null,"sizes"?: NonNullable<Json>,"status"?: string,"theme"?: string | null,"themeConfirmedAt"?: string | null,"themeConfirmedBy"?: string | null,"themeDnaVersionId"?: string | null,"updatedAt"?: string,"widthCm"?: number | null
                  }
                  Update: {
                    "collectionName"?: string,"createdAt"?: string,"createdBy"?: string | null,"heightCm"?: number | null,"id"?: string,"inputMode"?: string,"materialCodes"?: (string)[],"productShape"?: string | null,"revision"?: number,"sizeNote"?: string | null,"sizes"?: NonNullable<Json>,"status"?: string,"theme"?: string | null,"themeConfirmedAt"?: string | null,"themeConfirmedBy"?: string | null,"themeDnaVersionId"?: string | null,"updatedAt"?: string,"widthCm"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "CommercialProject_themeDnaVersionId_fkey"
      columns: ["themeDnaVersionId"]
isOneToOne: false
      referencedRelation: "ThemeDnaVersion"
      referencedColumns: ["id"]
    }
                  ]
                },"CommercialProjectImagePack": {
                  Row: {
                    "confirmedAt": string,"confirmedBy": string | null,"id": string,"materialCode": string,"patternSyncStatus": string,"productionMode": string,"projectId": string,"selectionReason": string | null,"usage": string,"versionId": string
                  }
                  ComputedFields: never
                  Insert: {
                    "confirmedAt"?: string,"confirmedBy"?: string | null,"id"?: string,"materialCode": string,"patternSyncStatus"?: string,"productionMode"?: string,"projectId": string,"selectionReason"?: string | null,"usage"?: string,"versionId": string
                  }
                  Update: {
                    "confirmedAt"?: string,"confirmedBy"?: string | null,"id"?: string,"materialCode"?: string,"patternSyncStatus"?: string,"productionMode"?: string,"projectId"?: string,"selectionReason"?: string | null,"usage"?: string,"versionId"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "CommercialProjectImagePack_materialCode_fkey"
      columns: ["materialCode"]
isOneToOne: false
      referencedRelation: "MaterialProfile"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "CommercialProjectImagePack_projectId_fkey"
      columns: ["projectId"]
isOneToOne: false
      referencedRelation: "CommercialProject"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "CommercialProjectImagePack_versionId_fkey"
      columns: ["versionId"]
isOneToOne: false
      referencedRelation: "CommercialImagePackVersion"
      referencedColumns: ["id"]
    }
                  ]
                },"CoreRuleVersion": {
                  Row: {
                    "createdAt": string,"criteria": NonNullable<Json>,"notes": string,"rubricVersion": string,"rules": NonNullable<Json>,"status": string,"version": string
                  }
                  ComputedFields: never
                  Insert: {
                    "createdAt"?: string,"criteria": NonNullable<Json>,"notes"?: string,"rubricVersion": string,"rules": NonNullable<Json>,"status": string,"version": string
                  }
                  Update: {
                    "createdAt"?: string,"criteria"?: NonNullable<Json>,"notes"?: string,"rubricVersion"?: string,"rules"?: NonNullable<Json>,"status"?: string,"version"?: string
                  }
                  Relationships: [
                    
                  ]
                },"CreativeAutoBrief": {
                  Row: {
                    "configKey": string,"createdAt": string,"createdBy": string | null,"id": string,"incompleteReason": string | null,"input": NonNullable<Json>,"inputHash": string,"model": string | null,"promptVersion": string,"provider": Database["public"]['Enums']["AiProvider"],"rawRejected": string | null,"result": NonNullable<Json>,"status": string,"usageLogId": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "configKey": string,"createdAt"?: string,"createdBy"?: string | null,"id"?: string,"incompleteReason"?: string | null,"input": NonNullable<Json>,"inputHash": string,"model"?: string | null,"promptVersion": string,"provider": Database["public"]['Enums']["AiProvider"],"rawRejected"?: string | null,"result"?: NonNullable<Json>,"status": string,"usageLogId"?: string | null
                  }
                  Update: {
                    "configKey"?: string,"createdAt"?: string,"createdBy"?: string | null,"id"?: string,"incompleteReason"?: string | null,"input"?: NonNullable<Json>,"inputHash"?: string,"model"?: string | null,"promptVersion"?: string,"provider"?: Database["public"]['Enums']["AiProvider"],"rawRejected"?: string | null,"result"?: NonNullable<Json>,"status"?: string,"usageLogId"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "CreativeAutoBrief_usageLogId_fkey"
      columns: ["usageLogId"]
isOneToOne: false
      referencedRelation: "AiUsageLog"
      referencedColumns: ["id"]
    }
                  ]
                },"CreativeConcept": {
                  Row: {
                    "content": NonNullable<Json>,"createdAt": string,"decidedAt": string | null,"decisionNote": string | null,"id": string,"parentConceptId": string | null,"position": number,"projectId": string,"runId": string | null,"source": string,"status": Database["public"]['Enums']["ConceptStatus"],"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "content": NonNullable<Json>,"createdAt"?: string,"decidedAt"?: string | null,"decisionNote"?: string | null,"id"?: string,"parentConceptId"?: string | null,"position": number,"projectId": string,"runId"?: string | null,"source": string,"status"?: Database["public"]['Enums']["ConceptStatus"],"title": string
                  }
                  Update: {
                    "content"?: NonNullable<Json>,"createdAt"?: string,"decidedAt"?: string | null,"decisionNote"?: string | null,"id"?: string,"parentConceptId"?: string | null,"position"?: number,"projectId"?: string,"runId"?: string | null,"source"?: string,"status"?: Database["public"]['Enums']["ConceptStatus"],"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "CreativeConcept_parentConceptId_fkey"
      columns: ["parentConceptId"]
isOneToOne: false
      referencedRelation: "CreativeConcept"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "CreativeConcept_projectId_fkey"
      columns: ["projectId"]
isOneToOne: false
      referencedRelation: "DesignProject"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "CreativeConcept_runId_fkey"
      columns: ["runId"]
isOneToOne: false
      referencedRelation: "CreativeRun"
      referencedColumns: ["id"]
    }
                  ]
                },"CreativeContextSnapshot": {
                  Row: {
                    "createdAt": string,"id": string,"imagesProvided": (string)[],"payload": NonNullable<Json>,"projectId": string,"referenceIds": (string)[],"ruleIds": (string)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "createdAt"?: string,"id"?: string,"imagesProvided"?: (string)[],"payload": NonNullable<Json>,"projectId": string,"referenceIds"?: (string)[],"ruleIds"?: (string)[]
                  }
                  Update: {
                    "createdAt"?: string,"id"?: string,"imagesProvided"?: (string)[],"payload"?: NonNullable<Json>,"projectId"?: string,"referenceIds"?: (string)[],"ruleIds"?: (string)[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "CreativeContextSnapshot_projectId_fkey"
      columns: ["projectId"]
isOneToOne: false
      referencedRelation: "DesignProject"
      referencedColumns: ["id"]
    }
                  ]
                },"CreativeOption": {
                  Row: {
                    "aliases": (string)[],"attributes": NonNullable<Json>,"category": string,"confidence": number | null,"createdAt": string,"createdBy": string | null,"description": string,"id": string,"key": string,"nameVi": string,"productLines": (string)[],"referenceArtworkId": string | null,"relatedStyles": (string)[],"relatedThemes": (string)[],"sortOrder": number,"source": string,"sourceUrl": string | null,"status": string,"tags": (string)[],"updatedAt": string
                  }
                  ComputedFields: never
                  Insert: {
                    "aliases"?: (string)[],"attributes"?: NonNullable<Json>,"category": string,"confidence"?: number | null,"createdAt"?: string,"createdBy"?: string | null,"description"?: string,"id"?: string,"key": string,"nameVi": string,"productLines"?: (string)[],"referenceArtworkId"?: string | null,"relatedStyles"?: (string)[],"relatedThemes"?: (string)[],"sortOrder"?: number,"source"?: string,"sourceUrl"?: string | null,"status"?: string,"tags"?: (string)[],"updatedAt"?: string
                  }
                  Update: {
                    "aliases"?: (string)[],"attributes"?: NonNullable<Json>,"category"?: string,"confidence"?: number | null,"createdAt"?: string,"createdBy"?: string | null,"description"?: string,"id"?: string,"key"?: string,"nameVi"?: string,"productLines"?: (string)[],"referenceArtworkId"?: string | null,"relatedStyles"?: (string)[],"relatedThemes"?: (string)[],"sortOrder"?: number,"source"?: string,"sourceUrl"?: string | null,"status"?: string,"tags"?: (string)[],"updatedAt"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "CreativeOption_referenceArtworkId_fkey"
      columns: ["referenceArtworkId"]
isOneToOne: false
      referencedRelation: "ReferenceArtwork"
      referencedColumns: ["id"]
    }
                  ]
                },"CreativeRun": {
                  Row: {
                    "contextSnapshotId": string | null,"createdAt": string,"errorMessage": string | null,"id": string,"kind": Database["public"]['Enums']["CreativeRunKind"],"model": string | null,"output": Json | null,"projectId": string | null,"provider": Database["public"]['Enums']["AiProvider"],"status": Database["public"]['Enums']["RunStatus"],"usageLogId": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "contextSnapshotId"?: string | null,"createdAt"?: string,"errorMessage"?: string | null,"id"?: string,"kind": Database["public"]['Enums']["CreativeRunKind"],"model"?: string | null,"output"?: Json | null,"projectId"?: string | null,"provider": Database["public"]['Enums']["AiProvider"],"status": Database["public"]['Enums']["RunStatus"],"usageLogId"?: string | null
                  }
                  Update: {
                    "contextSnapshotId"?: string | null,"createdAt"?: string,"errorMessage"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["CreativeRunKind"],"model"?: string | null,"output"?: Json | null,"projectId"?: string | null,"provider"?: Database["public"]['Enums']["AiProvider"],"status"?: Database["public"]['Enums']["RunStatus"],"usageLogId"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "CreativeRun_contextSnapshotId_fkey"
      columns: ["contextSnapshotId"]
isOneToOne: false
      referencedRelation: "CreativeContextSnapshot"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "CreativeRun_projectId_fkey"
      columns: ["projectId"]
isOneToOne: false
      referencedRelation: "DesignProject"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "CreativeRun_usageLogId_fkey"
      columns: ["usageLogId"]
isOneToOne: false
      referencedRelation: "AiUsageLog"
      referencedColumns: ["id"]
    }
                  ]
                },"DesignBrief": {
                  Row: {
                    "approvedAt": string | null,"approvedBy": string | null,"changeNote": string | null,"conceptId": string,"content": NonNullable<Json>,"createdAt": string,"id": string,"isCurrent": boolean,"projectId": string,"runId": string | null,"source": string,"status": Database["public"]['Enums']["BriefStatus"],"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "approvedAt"?: string | null,"approvedBy"?: string | null,"changeNote"?: string | null,"conceptId": string,"content": NonNullable<Json>,"createdAt"?: string,"id"?: string,"isCurrent"?: boolean,"projectId": string,"runId"?: string | null,"source": string,"status"?: Database["public"]['Enums']["BriefStatus"],"version": number
                  }
                  Update: {
                    "approvedAt"?: string | null,"approvedBy"?: string | null,"changeNote"?: string | null,"conceptId"?: string,"content"?: NonNullable<Json>,"createdAt"?: string,"id"?: string,"isCurrent"?: boolean,"projectId"?: string,"runId"?: string | null,"source"?: string,"status"?: Database["public"]['Enums']["BriefStatus"],"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "DesignBrief_conceptId_fkey"
      columns: ["conceptId"]
isOneToOne: false
      referencedRelation: "CreativeConcept"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "DesignBrief_projectId_fkey"
      columns: ["projectId"]
isOneToOne: false
      referencedRelation: "DesignProject"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "DesignBrief_runId_fkey"
      columns: ["runId"]
isOneToOne: false
      referencedRelation: "CreativeRun"
      referencedColumns: ["id"]
    }
                  ]
                },"DesignProject": {
                  Row: {
                    "additionalRequirements": string | null,"artworkCount": number,"aspectRatio": string,"briefMode": string,"briefSelections": Json | null,"code": string,"collectionName": string | null,"colorPreferences": string | null,"commercialObjectives": string | null,"contextReferenceIds": (string)[] | null,"contextRuleIds": (string)[] | null,"createdAt": string,"createdBy": string | null,"exactTexts": (string)[],"heightCm": number,"id": string,"name": string,"personalization": string | null,"preferredStyle": string | null,"productLineId": string,"productType": Database["public"]['Enums']["ProductType"],"qualityTarget": number,"selectedConceptId": string | null,"selectionReason": string | null,"shape": Database["public"]['Enums']["ArtworkShape"],"status": Database["public"]['Enums']["DesignProjectStatus"],"targetCustomer": string | null,"theme": string,"updatedAt": string,"widthCm": number
                  }
                  ComputedFields: never
                  Insert: {
                    "additionalRequirements"?: string | null,"artworkCount": number,"aspectRatio"?: string,"briefMode"?: string,"briefSelections"?: Json | null,"code"?: string,"collectionName"?: string | null,"colorPreferences"?: string | null,"commercialObjectives"?: string | null,"contextReferenceIds"?: (string)[] | null,"contextRuleIds"?: (string)[] | null,"createdAt"?: string,"createdBy"?: string | null,"exactTexts": (string)[],"heightCm"?: number,"id"?: string,"name": string,"personalization"?: string | null,"preferredStyle"?: string | null,"productLineId": string,"productType": Database["public"]['Enums']["ProductType"],"qualityTarget"?: number,"selectedConceptId"?: string | null,"selectionReason"?: string | null,"shape"?: Database["public"]['Enums']["ArtworkShape"],"status"?: Database["public"]['Enums']["DesignProjectStatus"],"targetCustomer"?: string | null,"theme": string,"updatedAt"?: string,"widthCm"?: number
                  }
                  Update: {
                    "additionalRequirements"?: string | null,"artworkCount"?: number,"aspectRatio"?: string,"briefMode"?: string,"briefSelections"?: Json | null,"code"?: string,"collectionName"?: string | null,"colorPreferences"?: string | null,"commercialObjectives"?: string | null,"contextReferenceIds"?: (string)[] | null,"contextRuleIds"?: (string)[] | null,"createdAt"?: string,"createdBy"?: string | null,"exactTexts"?: (string)[],"heightCm"?: number,"id"?: string,"name"?: string,"personalization"?: string | null,"preferredStyle"?: string | null,"productLineId"?: string,"productType"?: Database["public"]['Enums']["ProductType"],"qualityTarget"?: number,"selectedConceptId"?: string | null,"selectionReason"?: string | null,"shape"?: Database["public"]['Enums']["ArtworkShape"],"status"?: Database["public"]['Enums']["DesignProjectStatus"],"targetCustomer"?: string | null,"theme"?: string,"updatedAt"?: string,"widthCm"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "DesignProject_productLineId_fkey"
      columns: ["productLineId"]
isOneToOne: false
      referencedRelation: "ProductLine"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "DesignProject_selectedConceptId_fkey"
      columns: ["selectedConceptId"]
isOneToOne: false
      referencedRelation: "CreativeConcept"
      referencedColumns: ["id"]
    }
                  ]
                },"EvaluationRubric": {
                  Row: {
                    "createdAt": string,"criteria": NonNullable<Json>,"id": string,"notes": string | null,"productLineId": string,"status": string,"version": string
                  }
                  ComputedFields: never
                  Insert: {
                    "createdAt"?: string,"criteria": NonNullable<Json>,"id"?: string,"notes"?: string | null,"productLineId": string,"status"?: string,"version": string
                  }
                  Update: {
                    "createdAt"?: string,"criteria"?: NonNullable<Json>,"id"?: string,"notes"?: string | null,"productLineId"?: string,"status"?: string,"version"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "EvaluationRubric_productLineId_fkey"
      columns: ["productLineId"]
isOneToOne: false
      referencedRelation: "ProductLine"
      referencedColumns: ["id"]
    }
                  ]
                },"ExpertEvaluation": {
                  Row: {
                    "aestheticScore": number | null,"code": string | null,"comment": string | null,"commercialScore": number | null,"confidence": Database["public"]['Enums']["Confidence"] | null,"createdAt": string,"evaluatorType": Database["public"]['Enums']["EvaluatorType"],"id": string,"negativeSignals": (string)[] | null,"overallScore": number | null,"positiveSignals": (string)[] | null,"referenceArtworkId": string
                  }
                  ComputedFields: never
                  Insert: {
                    "aestheticScore"?: number | null,"code"?: string | null,"comment"?: string | null,"commercialScore"?: number | null,"confidence"?: Database["public"]['Enums']["Confidence"] | null,"createdAt"?: string,"evaluatorType": Database["public"]['Enums']["EvaluatorType"],"id"?: string,"negativeSignals"?: (string)[] | null,"overallScore"?: number | null,"positiveSignals"?: (string)[] | null,"referenceArtworkId": string
                  }
                  Update: {
                    "aestheticScore"?: number | null,"code"?: string | null,"comment"?: string | null,"commercialScore"?: number | null,"confidence"?: Database["public"]['Enums']["Confidence"] | null,"createdAt"?: string,"evaluatorType"?: Database["public"]['Enums']["EvaluatorType"],"id"?: string,"negativeSignals"?: (string)[] | null,"overallScore"?: number | null,"positiveSignals"?: (string)[] | null,"referenceArtworkId"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ExpertEvaluation_referenceArtworkId_fkey"
      columns: ["referenceArtworkId"]
isOneToOne: false
      referencedRelation: "ReferenceArtwork"
      referencedColumns: ["id"]
    }
                  ]
                },"ExpertRule": {
                  Row: {
                    "changeNote": string | null,"createdAt": string,"id": string,"isCurrent": boolean,"rationale": string | null,"ruleCode": string,"statement": string,"status": Database["public"]['Enums']["RuleStatus"],"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "changeNote"?: string | null,"createdAt"?: string,"id"?: string,"isCurrent"?: boolean,"rationale"?: string | null,"ruleCode": string,"statement": string,"status"?: Database["public"]['Enums']["RuleStatus"],"version": number
                  }
                  Update: {
                    "changeNote"?: string | null,"createdAt"?: string,"id"?: string,"isCurrent"?: boolean,"rationale"?: string | null,"ruleCode"?: string,"statement"?: string,"status"?: Database["public"]['Enums']["RuleStatus"],"version"?: number
                  }
                  Relationships: [
                    
                  ]
                },"FounderArtworkEvaluation": {
                  Row: {
                    "aestheticScore": number,"aiScoresVisible": boolean,"artworkPlanId": string,"comments": string | null,"commercialRationale": string | null,"commercialScore": number,"confidence": Database["public"]['Enums']["Confidence"],"createdAt": string,"createdBy": string,"decision": string,"firstImpression": string | null,"id": string,"negativeSignals": (string)[],"positiveSignals": (string)[],"projectId": string,"recommendations": string | null,"sha256": string,"versionId": string
                  }
                  ComputedFields: never
                  Insert: {
                    "aestheticScore": number,"aiScoresVisible": boolean,"artworkPlanId": string,"comments"?: string | null,"commercialRationale"?: string | null,"commercialScore": number,"confidence": Database["public"]['Enums']["Confidence"],"createdAt"?: string,"createdBy"?: string,"decision": string,"firstImpression"?: string | null,"id"?: string,"negativeSignals"?: (string)[],"positiveSignals"?: (string)[],"projectId": string,"recommendations"?: string | null,"sha256": string,"versionId": string
                  }
                  Update: {
                    "aestheticScore"?: number,"aiScoresVisible"?: boolean,"artworkPlanId"?: string,"comments"?: string | null,"commercialRationale"?: string | null,"commercialScore"?: number,"confidence"?: Database["public"]['Enums']["Confidence"],"createdAt"?: string,"createdBy"?: string,"decision"?: string,"firstImpression"?: string | null,"id"?: string,"negativeSignals"?: (string)[],"positiveSignals"?: (string)[],"projectId"?: string,"recommendations"?: string | null,"sha256"?: string,"versionId"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "FounderArtworkEvaluation_artworkPlanId_fkey"
      columns: ["artworkPlanId"]
isOneToOne: false
      referencedRelation: "ArtworkPlan"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "FounderArtworkEvaluation_projectId_fkey"
      columns: ["projectId"]
isOneToOne: false
      referencedRelation: "DesignProject"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "FounderArtworkEvaluation_versionId_fkey"
      columns: ["versionId"]
isOneToOne: false
      referencedRelation: "ArtworkVersion"
      referencedColumns: ["id"]
    }
                  ]
                },"GenerationPrompt": {
                  Row: {
                    "artworkPlanId": string,"briefId": string,"createdAt": string,"id": string,"projectId": string,"prompt": string,"settings": NonNullable<Json>,"target": Database["public"]['Enums']["PromptTarget"]
                  }
                  ComputedFields: never
                  Insert: {
                    "artworkPlanId": string,"briefId": string,"createdAt"?: string,"id"?: string,"projectId": string,"prompt": string,"settings"?: NonNullable<Json>,"target": Database["public"]['Enums']["PromptTarget"]
                  }
                  Update: {
                    "artworkPlanId"?: string,"briefId"?: string,"createdAt"?: string,"id"?: string,"projectId"?: string,"prompt"?: string,"settings"?: NonNullable<Json>,"target"?: Database["public"]['Enums']["PromptTarget"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "GenerationPrompt_artworkPlanId_fkey"
      columns: ["artworkPlanId"]
isOneToOne: false
      referencedRelation: "ArtworkPlan"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "GenerationPrompt_briefId_fkey"
      columns: ["briefId"]
isOneToOne: false
      referencedRelation: "DesignBrief"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "GenerationPrompt_projectId_fkey"
      columns: ["projectId"]
isOneToOne: false
      referencedRelation: "DesignProject"
      referencedColumns: ["id"]
    }
                  ]
                },"GoldenPromotion": {
                  Row: {
                    "approvalId": string,"createdAt": string,"createdBy": string | null,"founderEvaluationId": string,"id": string,"meetsSuggestion": boolean,"productLineCode": string,"reason": string,"referenceId": string,"style": string | null,"versionId": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approvalId": string,"createdAt"?: string,"createdBy"?: string | null,"founderEvaluationId": string,"id"?: string,"meetsSuggestion": boolean,"productLineCode": string,"reason": string,"referenceId": string,"style"?: string | null,"versionId": string
                  }
                  Update: {
                    "approvalId"?: string,"createdAt"?: string,"createdBy"?: string | null,"founderEvaluationId"?: string,"id"?: string,"meetsSuggestion"?: boolean,"productLineCode"?: string,"reason"?: string,"referenceId"?: string,"style"?: string | null,"versionId"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "GoldenPromotion_approvalId_fkey"
      columns: ["approvalId"]
isOneToOne: false
      referencedRelation: "ArtworkApproval"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "GoldenPromotion_founderEvaluationId_fkey"
      columns: ["founderEvaluationId"]
isOneToOne: false
      referencedRelation: "FounderArtworkEvaluation"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "GoldenPromotion_referenceId_fkey"
      columns: ["referenceId"]
isOneToOne: false
      referencedRelation: "ReferenceArtwork"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "GoldenPromotion_versionId_fkey"
      columns: ["versionId"]
isOneToOne: true
      referencedRelation: "ArtworkVersion"
      referencedColumns: ["id"]
    }
                  ]
                },"MasterArtwork": {
                  Row: {
                    "artworkPlanId": string,"briefId": string,"code": string,"collectionId": string | null,"createdAt": string,"currentApprovalId": string | null,"id": string,"printStatus": string,"productLineCode": string,"projectId": string,"status": string,"statusReason": string | null,"style": string | null,"tags": (string)[],"title": string,"updatedAt": string
                  }
                  ComputedFields: never
                  Insert: {
                    "artworkPlanId": string,"briefId": string,"code": string,"collectionId"?: string | null,"createdAt"?: string,"currentApprovalId"?: string | null,"id"?: string,"printStatus"?: string,"productLineCode": string,"projectId": string,"status"?: string,"statusReason"?: string | null,"style"?: string | null,"tags"?: (string)[],"title": string,"updatedAt"?: string
                  }
                  Update: {
                    "artworkPlanId"?: string,"briefId"?: string,"code"?: string,"collectionId"?: string | null,"createdAt"?: string,"currentApprovalId"?: string | null,"id"?: string,"printStatus"?: string,"productLineCode"?: string,"projectId"?: string,"status"?: string,"statusReason"?: string | null,"style"?: string | null,"tags"?: (string)[],"title"?: string,"updatedAt"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "MasterArtwork_artworkPlanId_fkey"
      columns: ["artworkPlanId"]
isOneToOne: true
      referencedRelation: "ArtworkPlan"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "MasterArtwork_briefId_fkey"
      columns: ["briefId"]
isOneToOne: false
      referencedRelation: "DesignBrief"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "MasterArtwork_collectionId_fkey"
      columns: ["collectionId"]
isOneToOne: false
      referencedRelation: "MasterCollection"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "MasterArtwork_currentApprovalId_fkey"
      columns: ["currentApprovalId"]
isOneToOne: true
      referencedRelation: "ArtworkApproval"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "MasterArtwork_projectId_fkey"
      columns: ["projectId"]
isOneToOne: false
      referencedRelation: "DesignProject"
      referencedColumns: ["id"]
    }
                  ]
                },"MasterArtworkEvent": {
                  Row: {
                    "action": string,"approvalId": string | null,"createdAt": string,"createdBy": string | null,"detail": NonNullable<Json>,"id": string,"masterArtworkId": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"approvalId"?: string | null,"createdAt"?: string,"createdBy"?: string | null,"detail"?: NonNullable<Json>,"id"?: string,"masterArtworkId": string
                  }
                  Update: {
                    "action"?: string,"approvalId"?: string | null,"createdAt"?: string,"createdBy"?: string | null,"detail"?: NonNullable<Json>,"id"?: string,"masterArtworkId"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "MasterArtworkEvent_approvalId_fkey"
      columns: ["approvalId"]
isOneToOne: false
      referencedRelation: "ArtworkApproval"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "MasterArtworkEvent_masterArtworkId_fkey"
      columns: ["masterArtworkId"]
isOneToOne: false
      referencedRelation: "MasterArtwork"
      referencedColumns: ["id"]
    }
                  ]
                },"MasterCollection": {
                  Row: {
                    "briefId": string,"code": string,"createdAt": string,"expectedCount": number,"id": string,"identity": Json | null,"name": string,"productLineCode": string,"productType": string,"projectId": string
                  }
                  ComputedFields: never
                  Insert: {
                    "briefId": string,"code": string,"createdAt"?: string,"expectedCount": number,"id"?: string,"identity"?: Json | null,"name": string,"productLineCode": string,"productType": string,"projectId": string
                  }
                  Update: {
                    "briefId"?: string,"code"?: string,"createdAt"?: string,"expectedCount"?: number,"id"?: string,"identity"?: Json | null,"name"?: string,"productLineCode"?: string,"productType"?: string,"projectId"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "MasterCollection_briefId_fkey"
      columns: ["briefId"]
isOneToOne: true
      referencedRelation: "DesignBrief"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "MasterCollection_projectId_fkey"
      columns: ["projectId"]
isOneToOne: false
      referencedRelation: "DesignProject"
      referencedColumns: ["id"]
    }
                  ]
                },"MaterialClaim": {
                  Row: {
                    "approvedAt": string | null,"approvedBy": string | null,"createdAt": string,"createdBy": string | null,"id": string,"kind": string,"materialCode": string,"section": string | null,"status": string,"text": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approvedAt"?: string | null,"approvedBy"?: string | null,"createdAt"?: string,"createdBy"?: string | null,"id"?: string,"kind": string,"materialCode": string,"section"?: string | null,"status"?: string,"text": string
                  }
                  Update: {
                    "approvedAt"?: string | null,"approvedBy"?: string | null,"createdAt"?: string,"createdBy"?: string | null,"id"?: string,"kind"?: string,"materialCode"?: string,"section"?: string | null,"status"?: string,"text"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "MaterialClaim_materialCode_fkey"
      columns: ["materialCode"]
isOneToOne: false
      referencedRelation: "MaterialProfile"
      referencedColumns: ["code"]
    }
                  ]
                },"MaterialContentEvent": {
                  Row: {
                    "action": string,"actorId": string | null,"after": NonNullable<Json>,"before": Json | null,"createdAt": string,"entity": string,"entityId": string,"id": string,"materialCode": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actorId"?: string | null,"after": NonNullable<Json>,"before"?: Json | null,"createdAt"?: string,"entity": string,"entityId": string,"id"?: string,"materialCode": string
                  }
                  Update: {
                    "action"?: string,"actorId"?: string | null,"after"?: NonNullable<Json>,"before"?: Json | null,"createdAt"?: string,"entity"?: string,"entityId"?: string,"id"?: string,"materialCode"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "MaterialContentEvent_materialCode_fkey"
      columns: ["materialCode"]
isOneToOne: false
      referencedRelation: "MaterialProfile"
      referencedColumns: ["code"]
    }
                  ]
                },"MaterialContentSection": {
                  Row: {
                    "code": string,"contentApproval": string,"contentApprovalRef": string | null,"contentApprovalSource": string | null,"contentApprovedAt": string | null,"contentApprovedBy": string | null,"createdAt": string,"detailedDescription": string | null,"emphasis": string | null,"headline": string | null,"id": string,"imageId": string | null,"legacyDisplayCode": string | null,"materialCode": string,"name": string,"patternSync": string | null,"requiredImage": string | null,"revision": number,"section": string,"shortDescription": string | null,"technicalNote": string | null,"technicalVerification": string,"technicalVerifiedAt": string | null,"technicalVerifiedBy": string | null,"updatedAt": string,"updatedBy": string | null,"verificationRequired": (string)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"contentApproval"?: string,"contentApprovalRef"?: string | null,"contentApprovalSource"?: string | null,"contentApprovedAt"?: string | null,"contentApprovedBy"?: string | null,"createdAt"?: string,"detailedDescription"?: string | null,"emphasis"?: string | null,"headline"?: string | null,"id"?: string,"imageId"?: string | null,"legacyDisplayCode"?: string | null,"materialCode": string,"name": string,"patternSync"?: string | null,"requiredImage"?: string | null,"revision"?: number,"section": string,"shortDescription"?: string | null,"technicalNote"?: string | null,"technicalVerification"?: string,"technicalVerifiedAt"?: string | null,"technicalVerifiedBy"?: string | null,"updatedAt"?: string,"updatedBy"?: string | null,"verificationRequired"?: (string)[]
                  }
                  Update: {
                    "code"?: string,"contentApproval"?: string,"contentApprovalRef"?: string | null,"contentApprovalSource"?: string | null,"contentApprovedAt"?: string | null,"contentApprovedBy"?: string | null,"createdAt"?: string,"detailedDescription"?: string | null,"emphasis"?: string | null,"headline"?: string | null,"id"?: string,"imageId"?: string | null,"legacyDisplayCode"?: string | null,"materialCode"?: string,"name"?: string,"patternSync"?: string | null,"requiredImage"?: string | null,"revision"?: number,"section"?: string,"shortDescription"?: string | null,"technicalNote"?: string | null,"technicalVerification"?: string,"technicalVerifiedAt"?: string | null,"technicalVerifiedBy"?: string | null,"updatedAt"?: string,"updatedBy"?: string | null,"verificationRequired"?: (string)[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "MaterialContentSection_imageId_fkey"
      columns: ["imageId"]
isOneToOne: false
      referencedRelation: "MaterialImage"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "MaterialContentSection_materialCode_fkey"
      columns: ["materialCode"]
isOneToOne: false
      referencedRelation: "MaterialProfile"
      referencedColumns: ["code"]
    }
                  ]
                },"MaterialImage": {
                  Row: {
                    "approvalStatus": string,"archivedAt": string | null,"category": string,"createdAt": string,"createdBy": string | null,"fileSizeBytes": number,"height": number,"id": string,"label": string | null,"materialCode": string,"mimeType": string,"originalFilename": string | null,"previewKey": string,"reviewedAt": string | null,"reviewedBy": string | null,"sha256": string,"storageKey": string,"thumbKey": string,"width": number
                  }
                  ComputedFields: never
                  Insert: {
                    "approvalStatus"?: string,"archivedAt"?: string | null,"category": string,"createdAt"?: string,"createdBy"?: string | null,"fileSizeBytes": number,"height": number,"id"?: string,"label"?: string | null,"materialCode": string,"mimeType": string,"originalFilename"?: string | null,"previewKey": string,"reviewedAt"?: string | null,"reviewedBy"?: string | null,"sha256": string,"storageKey": string,"thumbKey": string,"width": number
                  }
                  Update: {
                    "approvalStatus"?: string,"archivedAt"?: string | null,"category"?: string,"createdAt"?: string,"createdBy"?: string | null,"fileSizeBytes"?: number,"height"?: number,"id"?: string,"label"?: string | null,"materialCode"?: string,"mimeType"?: string,"originalFilename"?: string | null,"previewKey"?: string,"reviewedAt"?: string | null,"reviewedBy"?: string | null,"sha256"?: string,"storageKey"?: string,"thumbKey"?: string,"width"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "MaterialImage_materialCode_fkey"
      columns: ["materialCode"]
isOneToOne: false
      referencedRelation: "MaterialProfile"
      referencedColumns: ["code"]
    }
                  ]
                },"MaterialProfile": {
                  Row: {
                    "approvalStatus": string,"approvedAt": string | null,"approvedBy": string | null,"availableSizes": NonNullable<Json>,"backingDescription": string | null,"careInstructions": string | null,"code": string,"createdAt": string,"description": string | null,"displayName": string,"edgeDescription": string | null,"revision": number,"supportedShapes": (string)[],"surfaceDescription": string | null,"updatedAt": string,"updatedBy": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "approvalStatus"?: string,"approvedAt"?: string | null,"approvedBy"?: string | null,"availableSizes"?: NonNullable<Json>,"backingDescription"?: string | null,"careInstructions"?: string | null,"code": string,"createdAt"?: string,"description"?: string | null,"displayName": string,"edgeDescription"?: string | null,"revision"?: number,"supportedShapes"?: (string)[],"surfaceDescription"?: string | null,"updatedAt"?: string,"updatedBy"?: string | null
                  }
                  Update: {
                    "approvalStatus"?: string,"approvedAt"?: string | null,"approvedBy"?: string | null,"availableSizes"?: NonNullable<Json>,"backingDescription"?: string | null,"careInstructions"?: string | null,"code"?: string,"createdAt"?: string,"description"?: string | null,"displayName"?: string,"edgeDescription"?: string | null,"revision"?: number,"supportedShapes"?: (string)[],"surfaceDescription"?: string | null,"updatedAt"?: string,"updatedBy"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"MaterialProfileEvent": {
                  Row: {
                    "action": string,"actorId": string | null,"createdAt": string,"id": string,"materialCode": string,"revision": number,"snapshot": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actorId"?: string | null,"createdAt"?: string,"id"?: string,"materialCode": string,"revision": number,"snapshot": NonNullable<Json>
                  }
                  Update: {
                    "action"?: string,"actorId"?: string | null,"createdAt"?: string,"id"?: string,"materialCode"?: string,"revision"?: number,"snapshot"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "MaterialProfileEvent_materialCode_fkey"
      columns: ["materialCode"]
isOneToOne: false
      referencedRelation: "MaterialProfile"
      referencedColumns: ["code"]
    }
                  ]
                },"MaterialSpecification": {
                  Row: {
                    "createdAt": string,"createdBy": string | null,"id": string,"key": string,"kind": string,"materialCode": string,"note": string | null,"source": string,"status": string,"updatedAt": string,"value": NonNullable<Json>,"verifiedAt": string | null,"verifiedBy": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "createdAt"?: string,"createdBy"?: string | null,"id"?: string,"key": string,"kind": string,"materialCode": string,"note"?: string | null,"source"?: string,"status"?: string,"updatedAt"?: string,"value": NonNullable<Json>,"verifiedAt"?: string | null,"verifiedBy"?: string | null
                  }
                  Update: {
                    "createdAt"?: string,"createdBy"?: string | null,"id"?: string,"key"?: string,"kind"?: string,"materialCode"?: string,"note"?: string | null,"source"?: string,"status"?: string,"updatedAt"?: string,"value"?: NonNullable<Json>,"verifiedAt"?: string | null,"verifiedBy"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "MaterialSpecification_materialCode_fkey"
      columns: ["materialCode"]
isOneToOne: false
      referencedRelation: "MaterialProfile"
      referencedColumns: ["code"]
    }
                  ]
                },"ProductDesign": {
                  Row: {
                    "archivedAt": string | null,"createdAt": string,"createdBy": string | null,"displayOrder": number,"id": string,"masterArtworkId": string | null,"projectId": string,"representativeAssetId": string | null,"sampleCode": string | null,"sampleName": string,"updatedAt": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archivedAt"?: string | null,"createdAt"?: string,"createdBy"?: string | null,"displayOrder"?: number,"id"?: string,"masterArtworkId"?: string | null,"projectId": string,"representativeAssetId"?: string | null,"sampleCode"?: string | null,"sampleName": string,"updatedAt"?: string
                  }
                  Update: {
                    "archivedAt"?: string | null,"createdAt"?: string,"createdBy"?: string | null,"displayOrder"?: number,"id"?: string,"masterArtworkId"?: string | null,"projectId"?: string,"representativeAssetId"?: string | null,"sampleCode"?: string | null,"sampleName"?: string,"updatedAt"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ProductDesign_masterArtworkId_fkey"
      columns: ["masterArtworkId"]
isOneToOne: false
      referencedRelation: "MasterArtwork"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ProductDesign_projectId_fkey"
      columns: ["projectId"]
isOneToOne: false
      referencedRelation: "CommercialProject"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ProductDesign_representativeAssetId_fkey"
      columns: ["representativeAssetId"]
isOneToOne: false
      referencedRelation: "SourceAsset"
      referencedColumns: ["id"]
    }
                  ]
                },"ProductLine": {
                  Row: {
                    "code": string,"commercialPositioning": string | null,"createdAt": string,"description": string | null,"designRestrictions": string | null,"id": string,"nameVi": string,"sortOrder": number,"styleCharacteristics": string | null,"targetCustomer": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"commercialPositioning"?: string | null,"createdAt"?: string,"description"?: string | null,"designRestrictions"?: string | null,"id"?: string,"nameVi": string,"sortOrder": number,"styleCharacteristics"?: string | null,"targetCustomer"?: string | null
                  }
                  Update: {
                    "code"?: string,"commercialPositioning"?: string | null,"createdAt"?: string,"description"?: string | null,"designRestrictions"?: string | null,"id"?: string,"nameVi"?: string,"sortOrder"?: number,"styleCharacteristics"?: string | null,"targetCustomer"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"QualityLoopRun": {
                  Row: {
                    "candidateId": string,"costCeilingVnd": number,"createdAt": string,"createdBy": string | null,"cycles": NonNullable<Json>,"id": string,"imageProvider": Database["public"]['Enums']["AiProvider"],"maxCycles": number,"minImprovement": number,"projectId": string,"requestKey": string,"startVersionId": string,"status": string,"stopReason": string | null,"updatedAt": string,"visionProvider": Database["public"]['Enums']["AiProvider"]
                  }
                  ComputedFields: never
                  Insert: {
                    "candidateId": string,"costCeilingVnd": number,"createdAt"?: string,"createdBy"?: string | null,"cycles"?: NonNullable<Json>,"id"?: string,"imageProvider": Database["public"]['Enums']["AiProvider"],"maxCycles": number,"minImprovement"?: number,"projectId": string,"requestKey": string,"startVersionId": string,"status"?: string,"stopReason"?: string | null,"updatedAt"?: string,"visionProvider": Database["public"]['Enums']["AiProvider"]
                  }
                  Update: {
                    "candidateId"?: string,"costCeilingVnd"?: number,"createdAt"?: string,"createdBy"?: string | null,"cycles"?: NonNullable<Json>,"id"?: string,"imageProvider"?: Database["public"]['Enums']["AiProvider"],"maxCycles"?: number,"minImprovement"?: number,"projectId"?: string,"requestKey"?: string,"startVersionId"?: string,"status"?: string,"stopReason"?: string | null,"updatedAt"?: string,"visionProvider"?: Database["public"]['Enums']["AiProvider"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "QualityLoopRun_candidateId_fkey"
      columns: ["candidateId"]
isOneToOne: false
      referencedRelation: "ArtworkCandidate"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "QualityLoopRun_projectId_fkey"
      columns: ["projectId"]
isOneToOne: false
      referencedRelation: "DesignProject"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "QualityLoopRun_startVersionId_fkey"
      columns: ["startVersionId"]
isOneToOne: false
      referencedRelation: "ArtworkVersion"
      referencedColumns: ["id"]
    }
                  ]
                },"ReferenceArtwork": {
                  Row: {
                    "classification": Database["public"]['Enums']["ReferenceClassification"],"collection": string | null,"colorPalette": Json | null,"createdAt": string,"decorativeMotifs": (string)[],"dnaAnalysisId": string | null,"dnaConfirmedAt": string | null,"fileSizeBytes": number | null,"goldenCode": string | null,"height": number | null,"id": string,"imageStatus": Database["public"]['Enums']["ImageStatus"],"imageType": string | null,"legalExclusivity": Database["public"]['Enums']["ValidationStatus"],"mainSubject": string | null,"mimeType": string | null,"normalizationId": string | null,"notes": string | null,"originalFilename": string | null,"previewKey": string | null,"previewSizeBytes": number | null,"productLineId": string,"productShape": string | null,"profileConfidence": number | null,"profileConfirmedAt": string | null,"profileSource": string | null,"salesValidation": Database["public"]['Enums']["ValidationStatus"],"secondaryStyles": (string)[],"sha256": string | null,"sourceArtworkVersionId": string | null,"storageKey": string | null,"style": string | null,"tags": (string)[] | null,"technicalPrintStatus": Database["public"]['Enums']["ValidationStatus"],"thumbKey": string | null,"title": string,"updatedAt": string,"uploadedAt": string | null,"width": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "classification"?: Database["public"]['Enums']["ReferenceClassification"],"collection"?: string | null,"colorPalette"?: Json | null,"createdAt"?: string,"decorativeMotifs"?: (string)[],"dnaAnalysisId"?: string | null,"dnaConfirmedAt"?: string | null,"fileSizeBytes"?: number | null,"goldenCode"?: string | null,"height"?: number | null,"id"?: string,"imageStatus"?: Database["public"]['Enums']["ImageStatus"],"imageType"?: string | null,"legalExclusivity"?: Database["public"]['Enums']["ValidationStatus"],"mainSubject"?: string | null,"mimeType"?: string | null,"normalizationId"?: string | null,"notes"?: string | null,"originalFilename"?: string | null,"previewKey"?: string | null,"previewSizeBytes"?: number | null,"productLineId": string,"productShape"?: string | null,"profileConfidence"?: number | null,"profileConfirmedAt"?: string | null,"profileSource"?: string | null,"salesValidation"?: Database["public"]['Enums']["ValidationStatus"],"secondaryStyles"?: (string)[],"sha256"?: string | null,"sourceArtworkVersionId"?: string | null,"storageKey"?: string | null,"style"?: string | null,"tags"?: (string)[] | null,"technicalPrintStatus"?: Database["public"]['Enums']["ValidationStatus"],"thumbKey"?: string | null,"title": string,"updatedAt"?: string,"uploadedAt"?: string | null,"width"?: number | null
                  }
                  Update: {
                    "classification"?: Database["public"]['Enums']["ReferenceClassification"],"collection"?: string | null,"colorPalette"?: Json | null,"createdAt"?: string,"decorativeMotifs"?: (string)[],"dnaAnalysisId"?: string | null,"dnaConfirmedAt"?: string | null,"fileSizeBytes"?: number | null,"goldenCode"?: string | null,"height"?: number | null,"id"?: string,"imageStatus"?: Database["public"]['Enums']["ImageStatus"],"imageType"?: string | null,"legalExclusivity"?: Database["public"]['Enums']["ValidationStatus"],"mainSubject"?: string | null,"mimeType"?: string | null,"normalizationId"?: string | null,"notes"?: string | null,"originalFilename"?: string | null,"previewKey"?: string | null,"previewSizeBytes"?: number | null,"productLineId"?: string,"productShape"?: string | null,"profileConfidence"?: number | null,"profileConfirmedAt"?: string | null,"profileSource"?: string | null,"salesValidation"?: Database["public"]['Enums']["ValidationStatus"],"secondaryStyles"?: (string)[],"sha256"?: string | null,"sourceArtworkVersionId"?: string | null,"storageKey"?: string | null,"style"?: string | null,"tags"?: (string)[] | null,"technicalPrintStatus"?: Database["public"]['Enums']["ValidationStatus"],"thumbKey"?: string | null,"title"?: string,"updatedAt"?: string,"uploadedAt"?: string | null,"width"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "ReferenceArtwork_dnaAnalysisId_fkey"
      columns: ["dnaAnalysisId"]
isOneToOne: false
      referencedRelation: "ReferenceArtworkAnalysis"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ReferenceArtwork_normalizationId_fkey"
      columns: ["normalizationId"]
isOneToOne: false
      referencedRelation: "ReferenceNormalization"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ReferenceArtwork_productLineId_fkey"
      columns: ["productLineId"]
isOneToOne: false
      referencedRelation: "ProductLine"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ReferenceArtwork_sourceArtworkVersionId_fkey"
      columns: ["sourceArtworkVersionId"]
isOneToOne: false
      referencedRelation: "ArtworkVersion"
      referencedColumns: ["id"]
    }
                  ]
                },"ReferenceArtworkAnalysis": {
                  Row: {
                    "analysisMode": string,"confidence": string | null,"configKey": string,"confirmations": NonNullable<Json>,"createdAt": string,"createdBy": string | null,"crossCheckKey": string | null,"id": string,"imageSource": string | null,"incompleteReason": string | null,"learningValue": number | null,"mode": string,"model": string | null,"normalizationId": string | null,"palette": NonNullable<Json>,"pricingSnapshot": Json | null,"promptVersion": string,"provider": Database["public"]['Enums']["AiProvider"],"providerRequestId": string | null,"rawRejected": string | null,"reasoningTokens": number | null,"referenceArtworkId": string | null,"result": NonNullable<Json>,"rubricVersion": string | null,"smartAvailable": number | null,"smartCoverage": number | null,"smartRank": string | null,"smartTotal": number | null,"sourceSha256": string,"status": string,"technical": NonNullable<Json>,"usageLogId": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "analysisMode"?: string,"confidence"?: string | null,"configKey": string,"confirmations"?: NonNullable<Json>,"createdAt"?: string,"createdBy"?: string | null,"crossCheckKey"?: string | null,"id"?: string,"imageSource"?: string | null,"incompleteReason"?: string | null,"learningValue"?: number | null,"mode": string,"model"?: string | null,"normalizationId"?: string | null,"palette"?: NonNullable<Json>,"pricingSnapshot"?: Json | null,"promptVersion": string,"provider": Database["public"]['Enums']["AiProvider"],"providerRequestId"?: string | null,"rawRejected"?: string | null,"reasoningTokens"?: number | null,"referenceArtworkId"?: string | null,"result"?: NonNullable<Json>,"rubricVersion"?: string | null,"smartAvailable"?: number | null,"smartCoverage"?: number | null,"smartRank"?: string | null,"smartTotal"?: number | null,"sourceSha256": string,"status": string,"technical"?: NonNullable<Json>,"usageLogId"?: string | null
                  }
                  Update: {
                    "analysisMode"?: string,"confidence"?: string | null,"configKey"?: string,"confirmations"?: NonNullable<Json>,"createdAt"?: string,"createdBy"?: string | null,"crossCheckKey"?: string | null,"id"?: string,"imageSource"?: string | null,"incompleteReason"?: string | null,"learningValue"?: number | null,"mode"?: string,"model"?: string | null,"normalizationId"?: string | null,"palette"?: NonNullable<Json>,"pricingSnapshot"?: Json | null,"promptVersion"?: string,"provider"?: Database["public"]['Enums']["AiProvider"],"providerRequestId"?: string | null,"rawRejected"?: string | null,"reasoningTokens"?: number | null,"referenceArtworkId"?: string | null,"result"?: NonNullable<Json>,"rubricVersion"?: string | null,"smartAvailable"?: number | null,"smartCoverage"?: number | null,"smartRank"?: string | null,"smartTotal"?: number | null,"sourceSha256"?: string,"status"?: string,"technical"?: NonNullable<Json>,"usageLogId"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "ReferenceArtworkAnalysis_normalizationId_fkey"
      columns: ["normalizationId"]
isOneToOne: false
      referencedRelation: "ReferenceNormalization"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ReferenceArtworkAnalysis_referenceArtworkId_fkey"
      columns: ["referenceArtworkId"]
isOneToOne: false
      referencedRelation: "ReferenceArtwork"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ReferenceArtworkAnalysis_usageLogId_fkey"
      columns: ["usageLogId"]
isOneToOne: false
      referencedRelation: "AiUsageLog"
      referencedColumns: ["id"]
    }
                  ]
                },"ReferenceNormalization": {
                  Row: {
                    "confirmedBy": string | null,"createdAt": string,"detectionConfidence": number | null,"detectionId": string | null,"detectionSource": string | null,"fileSizeBytes": number | null,"height": number | null,"id": string,"imageType": string | null,"incomplete": boolean,"method": string,"options": NonNullable<Json>,"palette": Json | null,"previewKey": string | null,"processedAt": string | null,"productShape": string | null,"qcReport": Json | null,"referenceArtworkId": string,"region": NonNullable<Json>,"reviewStatus": string,"sha256": string | null,"sourceSha256": string,"status": string,"storageKey": string | null,"thumbKey": string | null,"variant": string | null,"width": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "confirmedBy"?: string | null,"createdAt"?: string,"detectionConfidence"?: number | null,"detectionId"?: string | null,"detectionSource"?: string | null,"fileSizeBytes"?: number | null,"height"?: number | null,"id"?: string,"imageType"?: string | null,"incomplete"?: boolean,"method": string,"options"?: NonNullable<Json>,"palette"?: Json | null,"previewKey"?: string | null,"processedAt"?: string | null,"productShape"?: string | null,"qcReport"?: Json | null,"referenceArtworkId": string,"region": NonNullable<Json>,"reviewStatus"?: string,"sha256"?: string | null,"sourceSha256": string,"status": string,"storageKey"?: string | null,"thumbKey"?: string | null,"variant"?: never,"width"?: number | null
                  }
                  Update: {
                    "confirmedBy"?: string | null,"createdAt"?: string,"detectionConfidence"?: number | null,"detectionId"?: string | null,"detectionSource"?: string | null,"fileSizeBytes"?: number | null,"height"?: number | null,"id"?: string,"imageType"?: string | null,"incomplete"?: boolean,"method"?: string,"options"?: NonNullable<Json>,"palette"?: Json | null,"previewKey"?: string | null,"processedAt"?: string | null,"productShape"?: string | null,"qcReport"?: Json | null,"referenceArtworkId"?: string,"region"?: NonNullable<Json>,"reviewStatus"?: string,"sha256"?: string | null,"sourceSha256"?: string,"status"?: string,"storageKey"?: string | null,"thumbKey"?: string | null,"variant"?: never,"width"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "ReferenceNormalization_detectionId_fkey"
      columns: ["detectionId"]
isOneToOne: false
      referencedRelation: "ReferenceRegionDetection"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ReferenceNormalization_referenceArtworkId_fkey"
      columns: ["referenceArtworkId"]
isOneToOne: false
      referencedRelation: "ReferenceArtwork"
      referencedColumns: ["id"]
    }
                  ]
                },"ReferenceRegionDetection": {
                  Row: {
                    "configKey": string,"createdAt": string,"createdBy": string | null,"id": string,"incompleteReason": string | null,"model": string | null,"promptVersion": string,"provider": Database["public"]['Enums']["AiProvider"],"rawRejected": string | null,"referenceArtworkId": string,"result": NonNullable<Json>,"sourceSha256": string,"status": string,"usageLogId": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "configKey": string,"createdAt"?: string,"createdBy"?: string | null,"id"?: string,"incompleteReason"?: string | null,"model"?: string | null,"promptVersion": string,"provider": Database["public"]['Enums']["AiProvider"],"rawRejected"?: string | null,"referenceArtworkId": string,"result"?: NonNullable<Json>,"sourceSha256": string,"status": string,"usageLogId"?: string | null
                  }
                  Update: {
                    "configKey"?: string,"createdAt"?: string,"createdBy"?: string | null,"id"?: string,"incompleteReason"?: string | null,"model"?: string | null,"promptVersion"?: string,"provider"?: Database["public"]['Enums']["AiProvider"],"rawRejected"?: string | null,"referenceArtworkId"?: string,"result"?: NonNullable<Json>,"sourceSha256"?: string,"status"?: string,"usageLogId"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "ReferenceRegionDetection_referenceArtworkId_fkey"
      columns: ["referenceArtworkId"]
isOneToOne: false
      referencedRelation: "ReferenceArtwork"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ReferenceRegionDetection_usageLogId_fkey"
      columns: ["usageLogId"]
isOneToOne: false
      referencedRelation: "AiUsageLog"
      referencedColumns: ["id"]
    }
                  ]
                },"RuleProposal": {
                  Row: {
                    "confidence": string,"createdAt": string,"details": Json | null,"id": string,"reasoning": string,"ruleCode": string,"runId": string | null,"sourceArtworkEvaluationIds": (string)[],"sourceEvaluationIds": (string)[],"supportingComments": (string)[],"title": string,"uncertainty": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "confidence": string,"createdAt"?: string,"details"?: Json | null,"id"?: string,"reasoning": string,"ruleCode": string,"runId"?: string | null,"sourceArtworkEvaluationIds"?: (string)[],"sourceEvaluationIds"?: (string)[],"supportingComments"?: (string)[],"title": string,"uncertainty"?: string | null
                  }
                  Update: {
                    "confidence"?: string,"createdAt"?: string,"details"?: Json | null,"id"?: string,"reasoning"?: string,"ruleCode"?: string,"runId"?: string | null,"sourceArtworkEvaluationIds"?: (string)[],"sourceEvaluationIds"?: (string)[],"supportingComments"?: (string)[],"title"?: string,"uncertainty"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "RuleProposal_runId_fkey"
      columns: ["runId"]
isOneToOne: false
      referencedRelation: "CreativeRun"
      referencedColumns: ["id"]
    }
                  ]
                },"SourceAsset": {
                  Row: {
                    "approvalStatus": string,"archivedAt": string | null,"createdAt": string,"createdBy": string | null,"designId": string | null,"displayOrder": number,"fileSizeBytes": number,"height": number,"id": string,"masterArtworkId": string | null,"materialCode": string | null,"mimeType": string,"originalFilename": string | null,"previewKey": string | null,"projectId": string,"replacesAssetId": string | null,"sha256": string,"sourceType": string,"storageBucket": string,"storageKey": string,"supersededAt": string | null,"thumbKey": string | null,"updatedAt": string,"width": number
                  }
                  ComputedFields: never
                  Insert: {
                    "approvalStatus"?: string,"archivedAt"?: string | null,"createdAt"?: string,"createdBy"?: string | null,"designId"?: string | null,"displayOrder"?: number,"fileSizeBytes": number,"height": number,"id"?: string,"masterArtworkId"?: string | null,"materialCode"?: string | null,"mimeType": string,"originalFilename"?: string | null,"previewKey"?: string | null,"projectId": string,"replacesAssetId"?: string | null,"sha256": string,"sourceType": string,"storageBucket": string,"storageKey": string,"supersededAt"?: string | null,"thumbKey"?: string | null,"updatedAt"?: string,"width": number
                  }
                  Update: {
                    "approvalStatus"?: string,"archivedAt"?: string | null,"createdAt"?: string,"createdBy"?: string | null,"designId"?: string | null,"displayOrder"?: number,"fileSizeBytes"?: number,"height"?: number,"id"?: string,"masterArtworkId"?: string | null,"materialCode"?: string | null,"mimeType"?: string,"originalFilename"?: string | null,"previewKey"?: string | null,"projectId"?: string,"replacesAssetId"?: string | null,"sha256"?: string,"sourceType"?: string,"storageBucket"?: string,"storageKey"?: string,"supersededAt"?: string | null,"thumbKey"?: string | null,"updatedAt"?: string,"width"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "SourceAsset_designId_fkey"
      columns: ["designId"]
isOneToOne: false
      referencedRelation: "ProductDesign"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "SourceAsset_masterArtworkId_fkey"
      columns: ["masterArtworkId"]
isOneToOne: false
      referencedRelation: "MasterArtwork"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "SourceAsset_projectId_fkey"
      columns: ["projectId"]
isOneToOne: false
      referencedRelation: "CommercialProject"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "SourceAsset_replacesAssetId_fkey"
      columns: ["replacesAssetId"]
isOneToOne: false
      referencedRelation: "SourceAsset"
      referencedColumns: ["id"]
    }
                  ]
                },"ThemeDnaVersion": {
                  Row: {
                    "basedOnVersionId": string | null,"createdAt": string,"createdBy": string | null,"dna": NonNullable<Json>,"id": string,"note": string | null,"origin": string,"presetCode": string,"projectId": string,"schemaVersion": string,"sourceAssetIds": (string)[],"versionNumber": number
                  }
                  ComputedFields: never
                  Insert: {
                    "basedOnVersionId"?: string | null,"createdAt"?: string,"createdBy"?: string | null,"dna": NonNullable<Json>,"id"?: string,"note"?: string | null,"origin": string,"presetCode": string,"projectId": string,"schemaVersion": string,"sourceAssetIds"?: (string)[],"versionNumber": number
                  }
                  Update: {
                    "basedOnVersionId"?: string | null,"createdAt"?: string,"createdBy"?: string | null,"dna"?: NonNullable<Json>,"id"?: string,"note"?: string | null,"origin"?: string,"presetCode"?: string,"projectId"?: string,"schemaVersion"?: string,"sourceAssetIds"?: (string)[],"versionNumber"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "ThemeDnaVersion_basedOnVersionId_fkey"
      columns: ["basedOnVersionId"]
isOneToOne: false
      referencedRelation: "ThemeDnaVersion"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ThemeDnaVersion_projectId_fkey"
      columns: ["projectId"]
isOneToOne: false
      referencedRelation: "CommercialProject"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "ai_usage_month":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"app_health":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"app_role":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"apply_reference_dna":
{ Args: { "p_analysis_id": string,"p_fields": (string)[],"p_id": string,"p_values": Json }; Returns: {
              "classification": Database["public"]['Enums']["ReferenceClassification"],
"collection": string | null,
"colorPalette": Json | null,
"createdAt": string,
"decorativeMotifs": (string)[],
"dnaAnalysisId": string | null,
"dnaConfirmedAt": string | null,
"fileSizeBytes": number | null,
"goldenCode": string | null,
"height": number | null,
"id": string,
"imageStatus": Database["public"]['Enums']["ImageStatus"],
"imageType": string | null,
"legalExclusivity": Database["public"]['Enums']["ValidationStatus"],
"mainSubject": string | null,
"mimeType": string | null,
"normalizationId": string | null,
"notes": string | null,
"originalFilename": string | null,
"previewKey": string | null,
"previewSizeBytes": number | null,
"productLineId": string,
"productShape": string | null,
"profileConfidence": number | null,
"profileConfirmedAt": string | null,
"profileSource": string | null,
"salesValidation": Database["public"]['Enums']["ValidationStatus"],
"secondaryStyles": (string)[],
"sha256": string | null,
"sourceArtworkVersionId": string | null,
"storageKey": string | null,
"style": string | null,
"tags": (string)[] | null,
"technicalPrintStatus": Database["public"]['Enums']["ValidationStatus"],
"thumbKey": string | null,
"title": string,
"updatedAt": string,
"uploadedAt": string | null,
"width": number | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "ReferenceArtwork"
        isOneToOne: false
        isSetofReturn: true
      } },
"approval_gate":
{ Args: { "p_version_id": string }; Returns: Json
                           },
"approve_artwork_version":
{ Args: { "p_notes"?: string,"p_override_reason"?: string,"p_request_key": string,"p_version_id": string }; Returns: {
              "aiEvaluationIds": (string)[],
"approvedAt": string,
"approvedBy": string,
"artworkPlanId": string,
"briefId": string,
"candidateId": string,
"founderEvaluationId": string,
"humanCheckIds": (string)[],
"id": string,
"notes": string | null,
"overrideReason": string | null,
"printValidation": string,
"projectId": string,
"qcReportId": string,
"qualityTarget": number,
"requestKey": string,
"revokedAt": string | null,
"revokedBy": string | null,
"revokeReason": string | null,
"sha256": string,
"status": string,
"storageKey": string,
"versionId": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "ArtworkApproval"
        isOneToOne: false
        isSetofReturn: true
      } },
"approve_brief":
{ Args: { "p_brief_id": string }; Returns: {
              "approvedAt": string | null,
"approvedBy": string | null,
"changeNote": string | null,
"conceptId": string,
"content": NonNullable<Json>,
"createdAt": string,
"id": string,
"isCurrent": boolean,
"projectId": string,
"runId": string | null,
"source": string,
"status": Database["public"]['Enums']["BriefStatus"],
"version": number
            }[]
                          SetofOptions: {
        from: "*"
        to: "DesignBrief"
        isOneToOne: false
        isSetofReturn: true
      } },
"approve_collection":
{ Args: { "p_brief_id": string,"p_checks": Json,"p_notes"?: string,"p_request_key": string }; Returns: {
              "approvalIds": (string)[],
"approvedAt": string,
"approvedBy": string,
"briefId": string,
"checks": NonNullable<Json>,
"id": string,
"notes": string | null,
"projectId": string,
"requestKey": string,
"revokedAt": string | null,
"revokedBy": string | null,
"revokeReason": string | null,
"status": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "CollectionApproval"
        isOneToOne: false
        isSetofReturn: true
      } },
"archive_master_artwork":
{ Args: { "p_archive": boolean,"p_id": string,"p_reason": string }; Returns: {
              "artworkPlanId": string,
"briefId": string,
"code": string,
"collectionId": string | null,
"createdAt": string,
"currentApprovalId": string | null,
"id": string,
"printStatus": string,
"productLineCode": string,
"projectId": string,
"status": string,
"statusReason": string | null,
"style": string | null,
"tags": (string)[],
"title": string,
"updatedAt": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "MasterArtwork"
        isOneToOne: false
        isSetofReturn: true
      } },
"archive_product_design":
{ Args: { "p_id": string }; Returns: undefined
                           },
"artwork_candidate_action":
{ Args: { "p_action": string,"p_blind"?: boolean,"p_candidate_id": string,"p_reason": string,"p_version_id"?: string }; Returns: {
              "artworkPlanId": string,
"briefId": string,
"code": string,
"createdAt": string,
"createdBy": string | null,
"currentVersionId": string | null,
"favorite": boolean,
"id": string,
"jobId": string | null,
"projectId": string,
"sourceModel": string | null,
"sourceProvider": Database["public"]['Enums']["AiProvider"],
"status": Database["public"]['Enums']["CandidateStatus"],
"updatedAt": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "ArtworkCandidate"
        isOneToOne: false
        isSetofReturn: true
      } },
"attach_original_image":
{ Args: { "p_id": string,"p_image": Json }; Returns: {
              "classification": Database["public"]['Enums']["ReferenceClassification"],
"collection": string | null,
"colorPalette": Json | null,
"createdAt": string,
"decorativeMotifs": (string)[],
"dnaAnalysisId": string | null,
"dnaConfirmedAt": string | null,
"fileSizeBytes": number | null,
"goldenCode": string | null,
"height": number | null,
"id": string,
"imageStatus": Database["public"]['Enums']["ImageStatus"],
"imageType": string | null,
"legalExclusivity": Database["public"]['Enums']["ValidationStatus"],
"mainSubject": string | null,
"mimeType": string | null,
"normalizationId": string | null,
"notes": string | null,
"originalFilename": string | null,
"previewKey": string | null,
"previewSizeBytes": number | null,
"productLineId": string,
"productShape": string | null,
"profileConfidence": number | null,
"profileConfirmedAt": string | null,
"profileSource": string | null,
"salesValidation": Database["public"]['Enums']["ValidationStatus"],
"secondaryStyles": (string)[],
"sha256": string | null,
"sourceArtworkVersionId": string | null,
"storageKey": string | null,
"style": string | null,
"tags": (string)[] | null,
"technicalPrintStatus": Database["public"]['Enums']["ValidationStatus"],
"thumbKey": string | null,
"title": string,
"updatedAt": string,
"uploadedAt": string | null,
"width": number | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "ReferenceArtwork"
        isOneToOne: false
        isSetofReturn: true
      } },
"cancel_artwork_job":
{ Args: { "p_job_id": string }; Returns: number
                           },
"complete_ai_usage":
{ Args: { "p_actual_cost_vnd"?: number,"p_error_code"?: string,"p_error_message"?: string,"p_id": string,"p_input_tokens"?: number,"p_output_tokens"?: number,"p_status": Database["public"]['Enums']["UsageStatus"] }; Returns: {
              "actualCostVnd": number | null,
"chargeAssumed": boolean,
"completedAt": string | null,
"costStatus": Database["public"]['Enums']["CostStatus"],
"createdAt": string,
"createdBy": string | null,
"errorCode": string | null,
"errorMessage": string | null,
"estimatedCostVnd": number,
"id": string,
"inputTokens": number | null,
"model": string | null,
"operation": string,
"outputTokens": number | null,
"projectId": string | null,
"provider": Database["public"]['Enums']["AiProvider"],
"requestKey": string,
"status": Database["public"]['Enums']["UsageStatus"]
            }[]
                          SetofOptions: {
        from: "*"
        to: "AiUsageLog"
        isOneToOne: false
        isSetofReturn: true
      } },
"complete_reference_normalization":
{ Args: { "p_id": string,"p_output": Json }; Returns: {
              "confirmedBy": string | null,
"createdAt": string,
"detectionConfidence": number | null,
"detectionId": string | null,
"detectionSource": string | null,
"fileSizeBytes": number | null,
"height": number | null,
"id": string,
"imageType": string | null,
"incomplete": boolean,
"method": string,
"options": NonNullable<Json>,
"palette": Json | null,
"previewKey": string | null,
"processedAt": string | null,
"productShape": string | null,
"qcReport": Json | null,
"referenceArtworkId": string,
"region": NonNullable<Json>,
"reviewStatus": string,
"sha256": string | null,
"sourceSha256": string,
"status": string,
"storageKey": string | null,
"thumbKey": string | null,
"variant": string | null,
"width": number | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "ReferenceNormalization"
        isOneToOne: false
        isSetofReturn: true
      } },
"create_artwork_job":
{ Args: { "p_base_version_id"?: string,"p_confirmation_id": string,"p_mode": Database["public"]['Enums']["ArtworkJobMode"],"p_request_key": string,"p_settings": Json,"p_slots": Json }; Returns: {
              "artworkPlanId": string,
"briefId": string,
"completedAt": string | null,
"confirmationId": string,
"createdAt": string,
"createdBy": string | null,
"estimatedCostVnd": number,
"id": string,
"mode": Database["public"]['Enums']["ArtworkJobMode"],
"projectId": string,
"requestedCount": number,
"requestKey": string,
"settings": NonNullable<Json>,
"status": Database["public"]['Enums']["ArtworkJobStatus"],
"updatedAt": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "ArtworkGenerationJob"
        isOneToOne: false
        isSetofReturn: true
      } },
"create_commercial_image_pack":
{ Args: { "p_custom": string,"p_material": string,"p_name": string,"p_theme": string }; Returns: {
              "compatibility": NonNullable<Json>,
"coverImageId": string | null,
"createdAt": string,
"createdBy": string | null,
"customTheme": string | null,
"duplicatedFromId": string | null,
"id": string,
"isDefault": boolean,
"materialCode": string,
"name": string,
"revision": number,
"status": string,
"themeCode": string,
"updatedAt": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "CommercialImagePack"
        isOneToOne: false
        isSetofReturn: true
      } },
"create_founder_evaluation":
{ Args: { "p_aesthetic_score": number,"p_comment"?: string,"p_commercial_score": number,"p_confidence": Database["public"]['Enums']["Confidence"],"p_negative_signals"?: (string)[],"p_positive_signals"?: (string)[],"p_reference_id": string }; Returns: {
              "aestheticScore": number | null,
"code": string | null,
"comment": string | null,
"commercialScore": number | null,
"confidence": Database["public"]['Enums']["Confidence"] | null,
"createdAt": string,
"evaluatorType": Database["public"]['Enums']["EvaluatorType"],
"id": string,
"negativeSignals": (string)[] | null,
"overallScore": number | null,
"positiveSignals": (string)[] | null,
"referenceArtworkId": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "ExpertEvaluation"
        isOneToOne: false
        isSetofReturn: true
      } },
"create_reference":
{ Args: { "p_classification": Database["public"]['Enums']["ReferenceClassification"],"p_collection"?: string,"p_image"?: Json,"p_notes"?: string,"p_product_line_code": string,"p_style"?: string,"p_tags"?: (string)[],"p_title": string }; Returns: {
              "classification": Database["public"]['Enums']["ReferenceClassification"],
"collection": string | null,
"colorPalette": Json | null,
"createdAt": string,
"decorativeMotifs": (string)[],
"dnaAnalysisId": string | null,
"dnaConfirmedAt": string | null,
"fileSizeBytes": number | null,
"goldenCode": string | null,
"height": number | null,
"id": string,
"imageStatus": Database["public"]['Enums']["ImageStatus"],
"imageType": string | null,
"legalExclusivity": Database["public"]['Enums']["ValidationStatus"],
"mainSubject": string | null,
"mimeType": string | null,
"normalizationId": string | null,
"notes": string | null,
"originalFilename": string | null,
"previewKey": string | null,
"previewSizeBytes": number | null,
"productLineId": string,
"productShape": string | null,
"profileConfidence": number | null,
"profileConfirmedAt": string | null,
"profileSource": string | null,
"salesValidation": Database["public"]['Enums']["ValidationStatus"],
"secondaryStyles": (string)[],
"sha256": string | null,
"sourceArtworkVersionId": string | null,
"storageKey": string | null,
"style": string | null,
"tags": (string)[] | null,
"technicalPrintStatus": Database["public"]['Enums']["ValidationStatus"],
"thumbKey": string | null,
"title": string,
"updatedAt": string,
"uploadedAt": string | null,
"width": number | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "ReferenceArtwork"
        isOneToOne: false
        isSetofReturn: true
      } },
"create_rubric_version":
{ Args: { "p_criteria": Json,"p_notes"?: string,"p_product_line_code": string,"p_version": string }; Returns: {
              "createdAt": string,
"criteria": NonNullable<Json>,
"id": string,
"notes": string | null,
"productLineId": string,
"status": string,
"version": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "EvaluationRubric"
        isOneToOne: false
        isSetofReturn: true
      } },
"create_rule":
{ Args: { "p_product_line_codes"?: (string)[],"p_rationale"?: string,"p_source_evaluation_ids"?: (string)[],"p_statement": string }; Returns: {
              "changeNote": string | null,
"createdAt": string,
"id": string,
"isCurrent": boolean,
"rationale": string | null,
"ruleCode": string,
"statement": string,
"status": Database["public"]['Enums']["RuleStatus"],
"version": number
            }[]
                          SetofOptions: {
        from: "*"
        to: "ExpertRule"
        isOneToOne: false
        isSetofReturn: true
      } },
"duplicate_commercial_image_pack":
{ Args: { "p_custom": string,"p_name": string,"p_pack": string,"p_theme": string }; Returns: {
              "compatibility": NonNullable<Json>,
"coverImageId": string | null,
"createdAt": string,
"createdBy": string | null,
"customTheme": string | null,
"duplicatedFromId": string | null,
"id": string,
"isDefault": boolean,
"materialCode": string,
"name": string,
"revision": number,
"status": string,
"themeCode": string,
"updatedAt": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "CommercialImagePack"
        isOneToOne: false
        isSetofReturn: true
      } },
"finish_artwork_attempt":
{ Args: { "p_actual_cost_vnd"?: number,"p_attempt_id": string,"p_error_code"?: string,"p_error_message"?: string,"p_input_tokens"?: number,"p_model"?: string,"p_output_tokens"?: number,"p_possibly_charged"?: boolean,"p_recovery_ref"?: string,"p_request_id"?: string,"p_status": Database["public"]['Enums']["ArtworkAttemptStatus"] }; Returns: {
              "artworkPlanId": string,
"baseVersionId": string | null,
"completedAt": string | null,
"createdAt": string,
"durationMs": number | null,
"errorCode": string | null,
"errorMessage": string | null,
"estimatedCostVnd": number,
"id": string,
"jobId": string,
"model": string | null,
"operation": string,
"params": NonNullable<Json>,
"possiblyCharged": boolean,
"projectId": string,
"promptSnapshot": string,
"provider": Database["public"]['Enums']["AiProvider"],
"providerRequestId": string | null,
"recoveryRef": string | null,
"referenceIds": (string)[],
"resultVersionId": string | null,
"retryOfAttemptId": string | null,
"slot": number,
"startedAt": string | null,
"status": Database["public"]['Enums']["ArtworkAttemptStatus"],
"usageLogId": string | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "ArtworkGenerationAttempt"
        isOneToOne: false
        isSetofReturn: true
      } },
"homies_storage_usage":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"import_material_section":
{ Args: { "p_approve": boolean,"p_fields": Json,"p_id": string,"p_ref": string }; Returns: {
              "code": string,
"contentApproval": string,
"contentApprovalRef": string | null,
"contentApprovalSource": string | null,
"contentApprovedAt": string | null,
"contentApprovedBy": string | null,
"createdAt": string,
"detailedDescription": string | null,
"emphasis": string | null,
"headline": string | null,
"id": string,
"imageId": string | null,
"legacyDisplayCode": string | null,
"materialCode": string,
"name": string,
"patternSync": string | null,
"requiredImage": string | null,
"revision": number,
"section": string,
"shortDescription": string | null,
"technicalNote": string | null,
"technicalVerification": string,
"technicalVerifiedAt": string | null,
"technicalVerifiedBy": string | null,
"updatedAt": string,
"updatedBy": string | null,
"verificationRequired": (string)[]
            }[]
                          SetofOptions: {
        from: "*"
        to: "MaterialContentSection"
        isOneToOne: false
        isSetofReturn: true
      } },
"is_app_founder":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_app_member":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_app_writer":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"knowledge_stats":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"link_reference_analyses":
{ Args: { "p_reference_id": string }; Returns: number
                           },
"mark_stale_artwork_attempts":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"new_commercial_pack_version":
{ Args: { "p_pack": string }; Returns: {
              "approvalNote": string | null,
"approvedAt": string | null,
"approvedBy": string | null,
"basedOnVersionId": string | null,
"createdAt": string,
"createdBy": string | null,
"id": string,
"packId": string,
"status": string,
"versionNumber": number
            }[]
                          SetofOptions: {
        from: "*"
        to: "CommercialImagePackVersion"
        isOneToOne: false
        isSetofReturn: true
      } },
"promote_to_golden":
{ Args: { "p_image": Json,"p_meets_suggestion": boolean,"p_reason": string,"p_style": string,"p_title": string,"p_version_id": string }; Returns: {
              "approvalId": string,
"createdAt": string,
"createdBy": string | null,
"founderEvaluationId": string,
"id": string,
"meetsSuggestion": boolean,
"productLineCode": string,
"reason": string,
"referenceId": string,
"style": string | null,
"versionId": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "GoldenPromotion"
        isOneToOne: false
        isSetofReturn: true
      } },
"reconcile_artwork_attempt":
{ Args: { "p_actual_cost_vnd": number,"p_attempt_id": string,"p_charged": boolean,"p_note": string }; Returns: {
              "artworkPlanId": string,
"baseVersionId": string | null,
"completedAt": string | null,
"createdAt": string,
"durationMs": number | null,
"errorCode": string | null,
"errorMessage": string | null,
"estimatedCostVnd": number,
"id": string,
"jobId": string,
"model": string | null,
"operation": string,
"params": NonNullable<Json>,
"possiblyCharged": boolean,
"projectId": string,
"promptSnapshot": string,
"provider": Database["public"]['Enums']["AiProvider"],
"providerRequestId": string | null,
"recoveryRef": string | null,
"referenceIds": (string)[],
"resultVersionId": string | null,
"retryOfAttemptId": string | null,
"slot": number,
"startedAt": string | null,
"status": Database["public"]['Enums']["ArtworkAttemptStatus"],
"usageLogId": string | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "ArtworkGenerationAttempt"
        isOneToOne: false
        isSetofReturn: true
      } },
"record_export":
{ Args: { "p_collection_id": string,"p_error"?: string,"p_files": Json,"p_kind": string,"p_manifest": Json,"p_master_id": string,"p_profile": string,"p_status": string }; Returns: {
              "collectionId": string | null,
"createdAt": string,
"createdBy": string | null,
"errorMessage": string | null,
"files": NonNullable<Json>,
"id": string,
"kind": string,
"manifest": Json | null,
"masterArtworkId": string | null,
"profile": string,
"status": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "ArtworkExportEvent"
        isOneToOne: false
        isSetofReturn: true
      } },
"record_failed_run":
{ Args: { "p_error": string,"p_kind": Database["public"]['Enums']["CreativeRunKind"],"p_model": string,"p_project_id": string,"p_provider": Database["public"]['Enums']["AiProvider"],"p_snapshot_id": string,"p_usage_log_id": string }; Returns: {
              "contextSnapshotId": string | null,
"createdAt": string,
"errorMessage": string | null,
"id": string,
"kind": Database["public"]['Enums']["CreativeRunKind"],
"model": string | null,
"output": Json | null,
"projectId": string | null,
"provider": Database["public"]['Enums']["AiProvider"],
"status": Database["public"]['Enums']["RunStatus"],
"usageLogId": string | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "CreativeRun"
        isOneToOne: false
        isSetofReturn: true
      } },
"reject_concepts":
{ Args: { "p_project_id": string,"p_reason": string }; Returns: number
                           },
"reorder_product_designs":
{ Args: { "p_ids": (string)[],"p_project_id": string }; Returns: undefined
                           },
"replace_source_asset":
{ Args: { "p_image": Json,"p_old_id": string }; Returns: {
              "approvalStatus": string,
"archivedAt": string | null,
"createdAt": string,
"createdBy": string | null,
"designId": string | null,
"displayOrder": number,
"fileSizeBytes": number,
"height": number,
"id": string,
"masterArtworkId": string | null,
"materialCode": string | null,
"mimeType": string,
"originalFilename": string | null,
"previewKey": string | null,
"projectId": string,
"replacesAssetId": string | null,
"sha256": string,
"sourceType": string,
"storageBucket": string,
"storageKey": string,
"supersededAt": string | null,
"thumbKey": string | null,
"updatedAt": string,
"width": number
            }[]
                          SetofOptions: {
        from: "*"
        to: "SourceAsset"
        isOneToOne: false
        isSetofReturn: true
      } },
"reserve_ai_usage":
{ Args: { "p_estimated_cost_vnd": number,"p_model": string,"p_operation": string,"p_project_id": string,"p_provider": Database["public"]['Enums']["AiProvider"],"p_request_key": string }; Returns: {
              "actualCostVnd": number | null,
"chargeAssumed": boolean,
"completedAt": string | null,
"costStatus": Database["public"]['Enums']["CostStatus"],
"createdAt": string,
"createdBy": string | null,
"errorCode": string | null,
"errorMessage": string | null,
"estimatedCostVnd": number,
"id": string,
"inputTokens": number | null,
"model": string | null,
"operation": string,
"outputTokens": number | null,
"projectId": string | null,
"provider": Database["public"]['Enums']["AiProvider"],
"requestKey": string,
"status": Database["public"]['Enums']["UsageStatus"]
            }[]
                          SetofOptions: {
        from: "*"
        to: "AiUsageLog"
        isOneToOne: false
        isSetofReturn: true
      } },
"reserve_quality_usage":
{ Args: { "p_estimated_cost_vnd": number,"p_model": string,"p_operation": string,"p_project_cap_vnd"?: number,"p_project_id": string,"p_provider": Database["public"]['Enums']["AiProvider"],"p_request_key": string }; Returns: {
              "actualCostVnd": number | null,
"chargeAssumed": boolean,
"completedAt": string | null,
"costStatus": Database["public"]['Enums']["CostStatus"],
"createdAt": string,
"createdBy": string | null,
"errorCode": string | null,
"errorMessage": string | null,
"estimatedCostVnd": number,
"id": string,
"inputTokens": number | null,
"model": string | null,
"operation": string,
"outputTokens": number | null,
"projectId": string | null,
"provider": Database["public"]['Enums']["AiProvider"],
"requestKey": string,
"status": Database["public"]['Enums']["UsageStatus"]
            }[]
                          SetofOptions: {
        from: "*"
        to: "AiUsageLog"
        isOneToOne: false
        isSetofReturn: true
      } },
"retry_failed_artwork_attempts":
{ Args: { "p_job_id": string }; Returns: number
                           },
"revise_rule":
{ Args: { "p_change_note": string,"p_product_line_codes"?: (string)[],"p_rationale"?: string,"p_rule_code": string,"p_source_evaluation_ids"?: (string)[],"p_statement": string }; Returns: {
              "changeNote": string | null,
"createdAt": string,
"id": string,
"isCurrent": boolean,
"rationale": string | null,
"ruleCode": string,
"statement": string,
"status": Database["public"]['Enums']["RuleStatus"],
"version": number
            }[]
                          SetofOptions: {
        from: "*"
        to: "ExpertRule"
        isOneToOne: false
        isSetofReturn: true
      } },
"revoke_artwork_approval":
{ Args: { "p_approval_id": string,"p_reason": string }; Returns: {
              "aiEvaluationIds": (string)[],
"approvedAt": string,
"approvedBy": string,
"artworkPlanId": string,
"briefId": string,
"candidateId": string,
"founderEvaluationId": string,
"humanCheckIds": (string)[],
"id": string,
"notes": string | null,
"overrideReason": string | null,
"printValidation": string,
"projectId": string,
"qcReportId": string,
"qualityTarget": number,
"requestKey": string,
"revokedAt": string | null,
"revokedBy": string | null,
"revokeReason": string | null,
"sha256": string,
"status": string,
"storageKey": string,
"versionId": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "ArtworkApproval"
        isOneToOne: false
        isSetofReturn: true
      } },
"save_artwork_rule_proposals":
{ Args: { "p_model": string,"p_output": Json,"p_provider": Database["public"]['Enums']["AiProvider"],"p_rules": Json,"p_usage_log_id": string }; Returns: {
              "confidence": string,
"createdAt": string,
"details": Json | null,
"id": string,
"reasoning": string,
"ruleCode": string,
"runId": string | null,
"sourceArtworkEvaluationIds": (string)[],
"sourceEvaluationIds": (string)[],
"supportingComments": (string)[],
"title": string,
"uncertainty": string | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "RuleProposal"
        isOneToOne: false
        isSetofReturn: true
      } },
"save_artwork_version":
{ Args: { "p_attempt_id": string,"p_candidate_id": string,"p_check_status": Database["public"]['Enums']["TechnicalCheckStatus"],"p_checks": Json,"p_meta": Json,"p_parent_version_id": string,"p_plan_id": string,"p_refinement_id": string }; Returns: {
              "artworkPlanId": string,
"attemptId": string | null,
"candidateId": string,
"createdAt": string,
"createdBy": string | null,
"derivation": Json | null,
"externalSource": string | null,
"fileSizeBytes": number,
"height": number,
"id": string,
"instructions": string | null,
"kind": Database["public"]['Enums']["ArtworkVersionKind"],
"mimeType": string,
"model": string | null,
"notes": string | null,
"parentVersionId": string | null,
"previewKey": string,
"previewSizeBytes": number,
"projectId": string,
"prompt": string | null,
"provider": Database["public"]['Enums']["AiProvider"] | null,
"refinementRequestId": string | null,
"sha256": string,
"storageKey": string,
"versionNumber": number,
"width": number
            }[]
                          SetofOptions: {
        from: "*"
        to: "ArtworkVersion"
        isOneToOne: false
        isSetofReturn: true
      } },
"save_brief_run":
{ Args: { "p_artworks": Json,"p_concept_id": string,"p_content": Json,"p_model": string,"p_output": Json,"p_project_id": string,"p_provider": Database["public"]['Enums']["AiProvider"],"p_snapshot_id": string,"p_usage_log_id": string }; Returns: {
              "approvedAt": string | null,
"approvedBy": string | null,
"changeNote": string | null,
"conceptId": string,
"content": NonNullable<Json>,
"createdAt": string,
"id": string,
"isCurrent": boolean,
"projectId": string,
"runId": string | null,
"source": string,
"status": Database["public"]['Enums']["BriefStatus"],
"version": number
            }[]
                          SetofOptions: {
        from: "*"
        to: "DesignBrief"
        isOneToOne: false
        isSetofReturn: true
      } },
"save_brief_version":
{ Args: { "p_artworks": Json,"p_change_note": string,"p_concept_id": string,"p_content": Json,"p_project_id": string,"p_run_id": string,"p_source": string }; Returns: {
              "approvedAt": string | null,
"approvedBy": string | null,
"changeNote": string | null,
"conceptId": string,
"content": NonNullable<Json>,
"createdAt": string,
"id": string,
"isCurrent": boolean,
"projectId": string,
"runId": string | null,
"source": string,
"status": Database["public"]['Enums']["BriefStatus"],
"version": number
            }[]
                          SetofOptions: {
        from: "*"
        to: "DesignBrief"
        isOneToOne: false
        isSetofReturn: true
      } },
"save_concept_edit":
{ Args: { "p_content": Json,"p_parent_id": string,"p_title": string }; Returns: {
              "content": NonNullable<Json>,
"createdAt": string,
"decidedAt": string | null,
"decisionNote": string | null,
"id": string,
"parentConceptId": string | null,
"position": number,
"projectId": string,
"runId": string | null,
"source": string,
"status": Database["public"]['Enums']["ConceptStatus"],
"title": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "CreativeConcept"
        isOneToOne: false
        isSetofReturn: true
      } },
"save_concept_run":
{ Args: { "p_concepts": Json,"p_model": string,"p_output": Json,"p_project_id": string,"p_provider": Database["public"]['Enums']["AiProvider"],"p_snapshot_id": string,"p_usage_log_id": string }; Returns: {
              "contextSnapshotId": string | null,
"createdAt": string,
"errorMessage": string | null,
"id": string,
"kind": Database["public"]['Enums']["CreativeRunKind"],
"model": string | null,
"output": Json | null,
"projectId": string | null,
"provider": Database["public"]['Enums']["AiProvider"],
"status": Database["public"]['Enums']["RunStatus"],
"usageLogId": string | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "CreativeRun"
        isOneToOne: false
        isSetofReturn: true
      } },
"save_generation_prompts":
{ Args: { "p_brief_id": string,"p_prompts": Json }; Returns: number
                           },
"save_rule_proposals":
{ Args: { "p_model": string,"p_output": Json,"p_provider": Database["public"]['Enums']["AiProvider"],"p_rules": Json,"p_usage_log_id": string }; Returns: {
              "confidence": string,
"createdAt": string,
"details": Json | null,
"id": string,
"reasoning": string,
"ruleCode": string,
"runId": string | null,
"sourceArtworkEvaluationIds": (string)[],
"sourceEvaluationIds": (string)[],
"supportingComments": (string)[],
"title": string,
"uncertainty": string | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "RuleProposal"
        isOneToOne: false
        isSetofReturn: true
      } },
"search_references":
{ Args: { "p_classification"?: Database["public"]['Enums']["ReferenceClassification"],"p_image_status"?: Database["public"]['Enums']["ImageStatus"],"p_product_line"?: string,"p_q"?: string }; Returns: {
              "classification": Database["public"]['Enums']["ReferenceClassification"],
"collection": string | null,
"colorPalette": Json | null,
"createdAt": string,
"decorativeMotifs": (string)[],
"dnaAnalysisId": string | null,
"dnaConfirmedAt": string | null,
"fileSizeBytes": number | null,
"goldenCode": string | null,
"height": number | null,
"id": string,
"imageStatus": Database["public"]['Enums']["ImageStatus"],
"imageType": string | null,
"legalExclusivity": Database["public"]['Enums']["ValidationStatus"],
"mainSubject": string | null,
"mimeType": string | null,
"normalizationId": string | null,
"notes": string | null,
"originalFilename": string | null,
"previewKey": string | null,
"previewSizeBytes": number | null,
"productLineId": string,
"productShape": string | null,
"profileConfidence": number | null,
"profileConfirmedAt": string | null,
"profileSource": string | null,
"salesValidation": Database["public"]['Enums']["ValidationStatus"],
"secondaryStyles": (string)[],
"sha256": string | null,
"sourceArtworkVersionId": string | null,
"storageKey": string | null,
"style": string | null,
"tags": (string)[] | null,
"technicalPrintStatus": Database["public"]['Enums']["ValidationStatus"],
"thumbKey": string | null,
"title": string,
"updatedAt": string,
"uploadedAt": string | null,
"width": number | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "ReferenceArtwork"
        isOneToOne: false
        isSetofReturn: true
      } },
"select_concept":
{ Args: { "p_concept_id": string,"p_reason": string }; Returns: {
              "additionalRequirements": string | null,
"artworkCount": number,
"aspectRatio": string,
"briefMode": string,
"briefSelections": Json | null,
"code": string,
"collectionName": string | null,
"colorPreferences": string | null,
"commercialObjectives": string | null,
"contextReferenceIds": (string)[] | null,
"contextRuleIds": (string)[] | null,
"createdAt": string,
"createdBy": string | null,
"exactTexts": (string)[],
"heightCm": number,
"id": string,
"name": string,
"personalization": string | null,
"preferredStyle": string | null,
"productLineId": string,
"productType": Database["public"]['Enums']["ProductType"],
"qualityTarget": number,
"selectedConceptId": string | null,
"selectionReason": string | null,
"shape": Database["public"]['Enums']["ArtworkShape"],
"status": Database["public"]['Enums']["DesignProjectStatus"],
"targetCustomer": string | null,
"theme": string,
"updatedAt": string,
"widthCm": number
            }[]
                          SetofOptions: {
        from: "*"
        to: "DesignProject"
        isOneToOne: false
        isSetofReturn: true
      } },
"set_default_commercial_image_pack":
{ Args: { "p_pack": string }; Returns: undefined
                           },
"set_master_print_status":
{ Args: { "p_detail"?: Json,"p_id": string,"p_note": string,"p_status": string }; Returns: {
              "artworkPlanId": string,
"briefId": string,
"code": string,
"collectionId": string | null,
"createdAt": string,
"currentApprovalId": string | null,
"id": string,
"printStatus": string,
"productLineCode": string,
"projectId": string,
"status": string,
"statusReason": string | null,
"style": string | null,
"tags": (string)[],
"title": string,
"updatedAt": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "MasterArtwork"
        isOneToOne: false
        isSetofReturn: true
      } },
"set_reference_image_profile":
{ Args: { "p_confidence": number,"p_image_type": string,"p_product_shape": string,"p_reference_id": string,"p_source": string }; Returns: undefined
                           },
"set_reference_normalization":
{ Args: { "p_normalization_id": string,"p_reference_id": string }; Returns: undefined
                           },
"set_rubric_status":
{ Args: { "p_rubric_id": string,"p_status": string }; Returns: {
              "createdAt": string,
"criteria": NonNullable<Json>,
"id": string,
"notes": string | null,
"productLineId": string,
"status": string,
"version": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "EvaluationRubric"
        isOneToOne: false
        isSetofReturn: true
      } },
"set_rule_status":
{ Args: { "p_rule_code": string,"p_status": Database["public"]['Enums']["RuleStatus"] }; Returns: {
              "changeNote": string | null,
"createdAt": string,
"id": string,
"isCurrent": boolean,
"rationale": string | null,
"ruleCode": string,
"statement": string,
"status": Database["public"]['Enums']["RuleStatus"],
"version": number
            }[]
                          SetofOptions: {
        from: "*"
        to: "ExpertRule"
        isOneToOne: false
        isSetofReturn: true
      } },
"skip_artwork_attempt":
{ Args: { "p_attempt_id": string,"p_message": string }; Returns: {
              "artworkPlanId": string,
"baseVersionId": string | null,
"completedAt": string | null,
"createdAt": string,
"durationMs": number | null,
"errorCode": string | null,
"errorMessage": string | null,
"estimatedCostVnd": number,
"id": string,
"jobId": string,
"model": string | null,
"operation": string,
"params": NonNullable<Json>,
"possiblyCharged": boolean,
"projectId": string,
"promptSnapshot": string,
"provider": Database["public"]['Enums']["AiProvider"],
"providerRequestId": string | null,
"recoveryRef": string | null,
"referenceIds": (string)[],
"resultVersionId": string | null,
"retryOfAttemptId": string | null,
"slot": number,
"startedAt": string | null,
"status": Database["public"]['Enums']["ArtworkAttemptStatus"],
"usageLogId": string | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "ArtworkGenerationAttempt"
        isOneToOne: false
        isSetofReturn: true
      } },
"start_artwork_attempt":
{ Args: { "p_attempt_id": string }; Returns: {
              "artworkPlanId": string,
"baseVersionId": string | null,
"completedAt": string | null,
"createdAt": string,
"durationMs": number | null,
"errorCode": string | null,
"errorMessage": string | null,
"estimatedCostVnd": number,
"id": string,
"jobId": string,
"model": string | null,
"operation": string,
"params": NonNullable<Json>,
"possiblyCharged": boolean,
"projectId": string,
"promptSnapshot": string,
"provider": Database["public"]['Enums']["AiProvider"],
"providerRequestId": string | null,
"recoveryRef": string | null,
"referenceIds": (string)[],
"resultVersionId": string | null,
"retryOfAttemptId": string | null,
"slot": number,
"startedAt": string | null,
"status": Database["public"]['Enums']["ArtworkAttemptStatus"],
"usageLogId": string | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "ArtworkGenerationAttempt"
        isOneToOne: false
        isSetofReturn: true
      } },
"update_master_metadata":
{ Args: { "p_id": string,"p_style": string,"p_tags": (string)[],"p_title": string }; Returns: {
              "artworkPlanId": string,
"briefId": string,
"code": string,
"collectionId": string | null,
"createdAt": string,
"currentApprovalId": string | null,
"id": string,
"printStatus": string,
"productLineCode": string,
"projectId": string,
"status": string,
"statusReason": string | null,
"style": string | null,
"tags": (string)[],
"title": string,
"updatedAt": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "MasterArtwork"
        isOneToOne: false
        isSetofReturn: true
      } },
"update_reference_metadata":
{ Args: { "p_classification": Database["public"]['Enums']["ReferenceClassification"],"p_collection"?: string,"p_id": string,"p_notes"?: string,"p_product_line_code": string,"p_style"?: string,"p_tags"?: (string)[],"p_title": string }; Returns: {
              "classification": Database["public"]['Enums']["ReferenceClassification"],
"collection": string | null,
"colorPalette": Json | null,
"createdAt": string,
"decorativeMotifs": (string)[],
"dnaAnalysisId": string | null,
"dnaConfirmedAt": string | null,
"fileSizeBytes": number | null,
"goldenCode": string | null,
"height": number | null,
"id": string,
"imageStatus": Database["public"]['Enums']["ImageStatus"],
"imageType": string | null,
"legalExclusivity": Database["public"]['Enums']["ValidationStatus"],
"mainSubject": string | null,
"mimeType": string | null,
"normalizationId": string | null,
"notes": string | null,
"originalFilename": string | null,
"previewKey": string | null,
"previewSizeBytes": number | null,
"productLineId": string,
"productShape": string | null,
"profileConfidence": number | null,
"profileConfirmedAt": string | null,
"profileSource": string | null,
"salesValidation": Database["public"]['Enums']["ValidationStatus"],
"secondaryStyles": (string)[],
"sha256": string | null,
"sourceArtworkVersionId": string | null,
"storageKey": string | null,
"style": string | null,
"tags": (string)[] | null,
"technicalPrintStatus": Database["public"]['Enums']["ValidationStatus"],
"thumbKey": string | null,
"title": string,
"updatedAt": string,
"uploadedAt": string | null,
"width": number | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "ReferenceArtwork"
        isOneToOne: false
        isSetofReturn: true
      } }
          }
          Enums: {
            "AiProvider": "MOCK"|"MANUAL"|"OPENAI"|"GEMINI","ArtworkAttemptStatus": "PENDING"|"RUNNING"|"SUCCEEDED"|"FAILED"|"CANCELLED"|"UNKNOWN_PROVIDER_STATUS"|"RECOVERY_PENDING","ArtworkJobMode": "MANUAL"|"SINGLE"|"PREMIUM"|"REFINEMENT","ArtworkJobStatus": "PENDING"|"RUNNING"|"SUCCEEDED"|"PARTIALLY_SUCCEEDED"|"FAILED"|"CANCELLED"|"UNKNOWN_PROVIDER_STATUS","ArtworkShape": "RECTANGLE"|"SQUARE"|"ROUND"|"OVAL"|"CUSTOM","ArtworkVersionKind": "GENERATED"|"MANUAL_IMPORT"|"PROVIDER_EDIT"|"MANUAL_REVISION"|"TEXT_LAYER"|"SIGNATURE"|"CROP_PAD","BriefStatus": "DRAFT"|"APPROVED","CandidateStatus": "ACTIVE"|"SHORTLISTED"|"REJECTED"|"ARCHIVED"|"SELECTED_FOR_REVIEW","ConceptStatus": "CANDIDATE"|"SELECTED"|"REJECTED","Confidence": "LOW"|"MEDIUM"|"HIGH"|"VERY_HIGH","CostStatus": "NONE"|"ESTIMATED"|"ACTUAL","CreativeRunKind": "CONCEPTS"|"BRIEF"|"RULE_EXTRACTION","DesignProjectStatus": "DRAFT"|"CONCEPTS_READY"|"CONCEPT_SELECTED"|"BRIEF_DRAFT"|"BRIEF_APPROVED"|"PROMPTS_READY","EvaluatorType": "FOUNDER"|"AI_HISTORICAL","ImageStatus": "AWAITING_UPLOAD"|"UPLOADED","ProductType": "SINGLE_MAT"|"COMBO_2"|"COMBO_3"|"CUSTOM_COLLECTION","PromptTarget": "OPENAI_IMAGE"|"GEMINI_IMAGE"|"MANUAL_CHATGPT"|"MANUAL_GEMINI","QcStatus": "PASS"|"FAIL"|"WARNING"|"NOT_CHECKED"|"REQUIRES_HUMAN_REVIEW","ReferenceClassification": "GOLDEN_REFERENCE"|"POSITIVE_REFERENCE"|"NEGATIVE_REFERENCE"|"GENERAL_REFERENCE","RuleStatus": "PROPOSED"|"CONFIRMED"|"ARCHIVED","RunStatus": "SUCCEEDED"|"FAILED","TechnicalCheckStatus": "PASSED"|"WARNING"|"FAILED","TypographyMode": "AI_TEXT"|"TEXT_LAYER","UsageStatus": "PENDING"|"SUCCEEDED"|"FAILED"|"BLOCKED","ValidationStatus": "PENDING"|"PASSED"|"FAILED"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "AiProvider": ["MOCK", "MANUAL", "OPENAI", "GEMINI"],"ArtworkAttemptStatus": ["PENDING", "RUNNING", "SUCCEEDED", "FAILED", "CANCELLED", "UNKNOWN_PROVIDER_STATUS", "RECOVERY_PENDING"],"ArtworkJobMode": ["MANUAL", "SINGLE", "PREMIUM", "REFINEMENT"],"ArtworkJobStatus": ["PENDING", "RUNNING", "SUCCEEDED", "PARTIALLY_SUCCEEDED", "FAILED", "CANCELLED", "UNKNOWN_PROVIDER_STATUS"],"ArtworkShape": ["RECTANGLE", "SQUARE", "ROUND", "OVAL", "CUSTOM"],"ArtworkVersionKind": ["GENERATED", "MANUAL_IMPORT", "PROVIDER_EDIT", "MANUAL_REVISION", "TEXT_LAYER", "SIGNATURE", "CROP_PAD"],"BriefStatus": ["DRAFT", "APPROVED"],"CandidateStatus": ["ACTIVE", "SHORTLISTED", "REJECTED", "ARCHIVED", "SELECTED_FOR_REVIEW"],"ConceptStatus": ["CANDIDATE", "SELECTED", "REJECTED"],"Confidence": ["LOW", "MEDIUM", "HIGH", "VERY_HIGH"],"CostStatus": ["NONE", "ESTIMATED", "ACTUAL"],"CreativeRunKind": ["CONCEPTS", "BRIEF", "RULE_EXTRACTION"],"DesignProjectStatus": ["DRAFT", "CONCEPTS_READY", "CONCEPT_SELECTED", "BRIEF_DRAFT", "BRIEF_APPROVED", "PROMPTS_READY"],"EvaluatorType": ["FOUNDER", "AI_HISTORICAL"],"ImageStatus": ["AWAITING_UPLOAD", "UPLOADED"],"ProductType": ["SINGLE_MAT", "COMBO_2", "COMBO_3", "CUSTOM_COLLECTION"],"PromptTarget": ["OPENAI_IMAGE", "GEMINI_IMAGE", "MANUAL_CHATGPT", "MANUAL_GEMINI"],"QcStatus": ["PASS", "FAIL", "WARNING", "NOT_CHECKED", "REQUIRES_HUMAN_REVIEW"],"ReferenceClassification": ["GOLDEN_REFERENCE", "POSITIVE_REFERENCE", "NEGATIVE_REFERENCE", "GENERAL_REFERENCE"],"RuleStatus": ["PROPOSED", "CONFIRMED", "ARCHIVED"],"RunStatus": ["SUCCEEDED", "FAILED"],"TechnicalCheckStatus": ["PASSED", "WARNING", "FAILED"],"TypographyMode": ["AI_TEXT", "TEXT_LAYER"],"UsageStatus": ["PENDING", "SUCCEEDED", "FAILED", "BLOCKED"],"ValidationStatus": ["PENDING", "PASSED", "FAILED"]
          }
        }
} as const
