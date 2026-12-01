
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
                    "additionalRequirements": string | null,"artworkCount": number,"aspectRatio": string,"code": string,"collectionName": string | null,"colorPreferences": string | null,"commercialObjectives": string | null,"contextReferenceIds": (string)[] | null,"contextRuleIds": (string)[] | null,"createdAt": string,"createdBy": string | null,"exactTexts": (string)[],"heightCm": number,"id": string,"name": string,"personalization": string | null,"preferredStyle": string | null,"productLineId": string,"productType": Database["public"]['Enums']["ProductType"],"qualityTarget": number,"selectedConceptId": string | null,"selectionReason": string | null,"shape": Database["public"]['Enums']["ArtworkShape"],"status": Database["public"]['Enums']["DesignProjectStatus"],"targetCustomer": string | null,"theme": string,"updatedAt": string,"widthCm": number
                  }
                  ComputedFields: never
                  Insert: {
                    "additionalRequirements"?: string | null,"artworkCount": number,"aspectRatio"?: string,"code"?: string,"collectionName"?: string | null,"colorPreferences"?: string | null,"commercialObjectives"?: string | null,"contextReferenceIds"?: (string)[] | null,"contextRuleIds"?: (string)[] | null,"createdAt"?: string,"createdBy"?: string | null,"exactTexts": (string)[],"heightCm"?: number,"id"?: string,"name": string,"personalization"?: string | null,"preferredStyle"?: string | null,"productLineId": string,"productType": Database["public"]['Enums']["ProductType"],"qualityTarget"?: number,"selectedConceptId"?: string | null,"selectionReason"?: string | null,"shape"?: Database["public"]['Enums']["ArtworkShape"],"status"?: Database["public"]['Enums']["DesignProjectStatus"],"targetCustomer"?: string | null,"theme": string,"updatedAt"?: string,"widthCm"?: number
                  }
                  Update: {
                    "additionalRequirements"?: string | null,"artworkCount"?: number,"aspectRatio"?: string,"code"?: string,"collectionName"?: string | null,"colorPreferences"?: string | null,"commercialObjectives"?: string | null,"contextReferenceIds"?: (string)[] | null,"contextRuleIds"?: (string)[] | null,"createdAt"?: string,"createdBy"?: string | null,"exactTexts"?: (string)[],"heightCm"?: number,"id"?: string,"name"?: string,"personalization"?: string | null,"preferredStyle"?: string | null,"productLineId"?: string,"productType"?: Database["public"]['Enums']["ProductType"],"qualityTarget"?: number,"selectedConceptId"?: string | null,"selectionReason"?: string | null,"shape"?: Database["public"]['Enums']["ArtworkShape"],"status"?: Database["public"]['Enums']["DesignProjectStatus"],"targetCustomer"?: string | null,"theme"?: string,"updatedAt"?: string,"widthCm"?: number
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
                },"ReferenceArtwork": {
                  Row: {
                    "classification": Database["public"]['Enums']["ReferenceClassification"],"collection": string | null,"createdAt": string,"fileSizeBytes": number | null,"goldenCode": string | null,"height": number | null,"id": string,"imageStatus": Database["public"]['Enums']["ImageStatus"],"legalExclusivity": Database["public"]['Enums']["ValidationStatus"],"mimeType": string | null,"notes": string | null,"originalFilename": string | null,"previewKey": string | null,"previewSizeBytes": number | null,"productLineId": string,"salesValidation": Database["public"]['Enums']["ValidationStatus"],"sha256": string | null,"storageKey": string | null,"style": string | null,"tags": (string)[] | null,"technicalPrintStatus": Database["public"]['Enums']["ValidationStatus"],"thumbKey": string | null,"title": string,"updatedAt": string,"uploadedAt": string | null,"width": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "classification"?: Database["public"]['Enums']["ReferenceClassification"],"collection"?: string | null,"createdAt"?: string,"fileSizeBytes"?: number | null,"goldenCode"?: string | null,"height"?: number | null,"id"?: string,"imageStatus"?: Database["public"]['Enums']["ImageStatus"],"legalExclusivity"?: Database["public"]['Enums']["ValidationStatus"],"mimeType"?: string | null,"notes"?: string | null,"originalFilename"?: string | null,"previewKey"?: string | null,"previewSizeBytes"?: number | null,"productLineId": string,"salesValidation"?: Database["public"]['Enums']["ValidationStatus"],"sha256"?: string | null,"storageKey"?: string | null,"style"?: string | null,"tags"?: (string)[] | null,"technicalPrintStatus"?: Database["public"]['Enums']["ValidationStatus"],"thumbKey"?: string | null,"title": string,"updatedAt"?: string,"uploadedAt"?: string | null,"width"?: number | null
                  }
                  Update: {
                    "classification"?: Database["public"]['Enums']["ReferenceClassification"],"collection"?: string | null,"createdAt"?: string,"fileSizeBytes"?: number | null,"goldenCode"?: string | null,"height"?: number | null,"id"?: string,"imageStatus"?: Database["public"]['Enums']["ImageStatus"],"legalExclusivity"?: Database["public"]['Enums']["ValidationStatus"],"mimeType"?: string | null,"notes"?: string | null,"originalFilename"?: string | null,"previewKey"?: string | null,"previewSizeBytes"?: number | null,"productLineId"?: string,"salesValidation"?: Database["public"]['Enums']["ValidationStatus"],"sha256"?: string | null,"storageKey"?: string | null,"style"?: string | null,"tags"?: (string)[] | null,"technicalPrintStatus"?: Database["public"]['Enums']["ValidationStatus"],"thumbKey"?: string | null,"title"?: string,"updatedAt"?: string,"uploadedAt"?: string | null,"width"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "ReferenceArtwork_productLineId_fkey"
      columns: ["productLineId"]
isOneToOne: false
      referencedRelation: "ProductLine"
      referencedColumns: ["id"]
    }
                  ]
                },"RuleProposal": {
                  Row: {
                    "confidence": string,"createdAt": string,"id": string,"reasoning": string,"ruleCode": string,"runId": string | null,"sourceEvaluationIds": (string)[],"supportingComments": (string)[],"title": string,"uncertainty": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "confidence": string,"createdAt"?: string,"id"?: string,"reasoning": string,"ruleCode": string,"runId"?: string | null,"sourceEvaluationIds"?: (string)[],"supportingComments"?: (string)[],"title": string,"uncertainty"?: string | null
                  }
                  Update: {
                    "confidence"?: string,"createdAt"?: string,"id"?: string,"reasoning"?: string,"ruleCode"?: string,"runId"?: string | null,"sourceEvaluationIds"?: (string)[],"supportingComments"?: (string)[],"title"?: string,"uncertainty"?: string | null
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
"createdAt": string,
"fileSizeBytes": number | null,
"goldenCode": string | null,
"height": number | null,
"id": string,
"imageStatus": Database["public"]['Enums']["ImageStatus"],
"legalExclusivity": Database["public"]['Enums']["ValidationStatus"],
"mimeType": string | null,
"notes": string | null,
"originalFilename": string | null,
"previewKey": string | null,
"previewSizeBytes": number | null,
"productLineId": string,
"salesValidation": Database["public"]['Enums']["ValidationStatus"],
"sha256": string | null,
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
"createdAt": string,
"fileSizeBytes": number | null,
"goldenCode": string | null,
"height": number | null,
"id": string,
"imageStatus": Database["public"]['Enums']["ImageStatus"],
"legalExclusivity": Database["public"]['Enums']["ValidationStatus"],
"mimeType": string | null,
"notes": string | null,
"originalFilename": string | null,
"previewKey": string | null,
"previewSizeBytes": number | null,
"productLineId": string,
"salesValidation": Database["public"]['Enums']["ValidationStatus"],
"sha256": string | null,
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
"is_app_member":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"knowledge_stats":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"mark_stale_artwork_attempts":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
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
"id": string,
"reasoning": string,
"ruleCode": string,
"runId": string | null,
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
"createdAt": string,
"fileSizeBytes": number | null,
"goldenCode": string | null,
"height": number | null,
"id": string,
"imageStatus": Database["public"]['Enums']["ImageStatus"],
"legalExclusivity": Database["public"]['Enums']["ValidationStatus"],
"mimeType": string | null,
"notes": string | null,
"originalFilename": string | null,
"previewKey": string | null,
"previewSizeBytes": number | null,
"productLineId": string,
"salesValidation": Database["public"]['Enums']["ValidationStatus"],
"sha256": string | null,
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
"update_reference_metadata":
{ Args: { "p_classification": Database["public"]['Enums']["ReferenceClassification"],"p_collection"?: string,"p_id": string,"p_notes"?: string,"p_product_line_code": string,"p_style"?: string,"p_tags"?: (string)[],"p_title": string }; Returns: {
              "classification": Database["public"]['Enums']["ReferenceClassification"],
"collection": string | null,
"createdAt": string,
"fileSizeBytes": number | null,
"goldenCode": string | null,
"height": number | null,
"id": string,
"imageStatus": Database["public"]['Enums']["ImageStatus"],
"legalExclusivity": Database["public"]['Enums']["ValidationStatus"],
"mimeType": string | null,
"notes": string | null,
"originalFilename": string | null,
"previewKey": string | null,
"previewSizeBytes": number | null,
"productLineId": string,
"salesValidation": Database["public"]['Enums']["ValidationStatus"],
"sha256": string | null,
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
            "AiProvider": "MOCK"|"MANUAL"|"OPENAI"|"GEMINI","ArtworkAttemptStatus": "PENDING"|"RUNNING"|"SUCCEEDED"|"FAILED"|"CANCELLED"|"UNKNOWN_PROVIDER_STATUS"|"RECOVERY_PENDING","ArtworkJobMode": "MANUAL"|"SINGLE"|"PREMIUM"|"REFINEMENT","ArtworkJobStatus": "PENDING"|"RUNNING"|"SUCCEEDED"|"PARTIALLY_SUCCEEDED"|"FAILED"|"CANCELLED"|"UNKNOWN_PROVIDER_STATUS","ArtworkShape": "RECTANGLE"|"SQUARE"|"ROUND"|"OVAL"|"CUSTOM","ArtworkVersionKind": "GENERATED"|"MANUAL_IMPORT"|"PROVIDER_EDIT"|"MANUAL_REVISION"|"TEXT_LAYER"|"SIGNATURE"|"CROP_PAD","BriefStatus": "DRAFT"|"APPROVED","CandidateStatus": "ACTIVE"|"SHORTLISTED"|"REJECTED"|"ARCHIVED"|"SELECTED_FOR_REVIEW","ConceptStatus": "CANDIDATE"|"SELECTED"|"REJECTED","Confidence": "LOW"|"MEDIUM"|"HIGH"|"VERY_HIGH","CostStatus": "NONE"|"ESTIMATED"|"ACTUAL","CreativeRunKind": "CONCEPTS"|"BRIEF"|"RULE_EXTRACTION","DesignProjectStatus": "DRAFT"|"CONCEPTS_READY"|"CONCEPT_SELECTED"|"BRIEF_DRAFT"|"BRIEF_APPROVED"|"PROMPTS_READY","EvaluatorType": "FOUNDER"|"AI_HISTORICAL","ImageStatus": "AWAITING_UPLOAD"|"UPLOADED","ProductType": "SINGLE_MAT"|"COMBO_2"|"COMBO_3"|"CUSTOM_COLLECTION","PromptTarget": "OPENAI_IMAGE"|"GEMINI_IMAGE"|"MANUAL_CHATGPT"|"MANUAL_GEMINI","ReferenceClassification": "GOLDEN_REFERENCE"|"POSITIVE_REFERENCE"|"NEGATIVE_REFERENCE"|"GENERAL_REFERENCE","RuleStatus": "PROPOSED"|"CONFIRMED"|"ARCHIVED","RunStatus": "SUCCEEDED"|"FAILED","TechnicalCheckStatus": "PASSED"|"WARNING"|"FAILED","TypographyMode": "AI_TEXT"|"TEXT_LAYER","UsageStatus": "PENDING"|"SUCCEEDED"|"FAILED"|"BLOCKED","ValidationStatus": "PENDING"|"PASSED"|"FAILED"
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
            "AiProvider": ["MOCK", "MANUAL", "OPENAI", "GEMINI"],"ArtworkAttemptStatus": ["PENDING", "RUNNING", "SUCCEEDED", "FAILED", "CANCELLED", "UNKNOWN_PROVIDER_STATUS", "RECOVERY_PENDING"],"ArtworkJobMode": ["MANUAL", "SINGLE", "PREMIUM", "REFINEMENT"],"ArtworkJobStatus": ["PENDING", "RUNNING", "SUCCEEDED", "PARTIALLY_SUCCEEDED", "FAILED", "CANCELLED", "UNKNOWN_PROVIDER_STATUS"],"ArtworkShape": ["RECTANGLE", "SQUARE", "ROUND", "OVAL", "CUSTOM"],"ArtworkVersionKind": ["GENERATED", "MANUAL_IMPORT", "PROVIDER_EDIT", "MANUAL_REVISION", "TEXT_LAYER", "SIGNATURE", "CROP_PAD"],"BriefStatus": ["DRAFT", "APPROVED"],"CandidateStatus": ["ACTIVE", "SHORTLISTED", "REJECTED", "ARCHIVED", "SELECTED_FOR_REVIEW"],"ConceptStatus": ["CANDIDATE", "SELECTED", "REJECTED"],"Confidence": ["LOW", "MEDIUM", "HIGH", "VERY_HIGH"],"CostStatus": ["NONE", "ESTIMATED", "ACTUAL"],"CreativeRunKind": ["CONCEPTS", "BRIEF", "RULE_EXTRACTION"],"DesignProjectStatus": ["DRAFT", "CONCEPTS_READY", "CONCEPT_SELECTED", "BRIEF_DRAFT", "BRIEF_APPROVED", "PROMPTS_READY"],"EvaluatorType": ["FOUNDER", "AI_HISTORICAL"],"ImageStatus": ["AWAITING_UPLOAD", "UPLOADED"],"ProductType": ["SINGLE_MAT", "COMBO_2", "COMBO_3", "CUSTOM_COLLECTION"],"PromptTarget": ["OPENAI_IMAGE", "GEMINI_IMAGE", "MANUAL_CHATGPT", "MANUAL_GEMINI"],"ReferenceClassification": ["GOLDEN_REFERENCE", "POSITIVE_REFERENCE", "NEGATIVE_REFERENCE", "GENERAL_REFERENCE"],"RuleStatus": ["PROPOSED", "CONFIRMED", "ARCHIVED"],"RunStatus": ["SUCCEEDED", "FAILED"],"TechnicalCheckStatus": ["PASSED", "WARNING", "FAILED"],"TypographyMode": ["AI_TEXT", "TEXT_LAYER"],"UsageStatus": ["PENDING", "SUCCEEDED", "FAILED", "BLOCKED"],"ValidationStatus": ["PENDING", "PASSED", "FAILED"]
          }
        }
} as const
