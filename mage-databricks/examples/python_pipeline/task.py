import json
import os
import sys

def main():
    pipeline_id = os.environ.get("PIPELINE_ID", "default")
    print(f"[Python Worker Node] Executing task for pipeline: {pipeline_id}")
    
    output = {
        "status": "completed",
        "pipeline_id": pipeline_id,
        "records_ingested": 42,
        "sample_data": ["chapter_1", "chapter_2", "chapter_3"]
    }
    
    print(json.dumps(output))

if __name__ == "__main__":
    main()
