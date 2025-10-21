from flask import Flask, jsonify, request, send_from_directory
from flask_cors import CORS
from db import supabase
from datetime import datetime, timedelta
from functions import (
    get_amount_for_rule,
    get_country_for_rule,
    generate_transaction_id
)
import random, os, json

app = Flask(__name__)
CORS(app)

@app.route("/")
def index():
    return jsonify({"message": "✅ Flask server connected successfully"})


# =========================================================
# RULES ENDPOINTS
# =========================================================
@app.route("/rules", methods=["GET"])
def get_rules():
    """Return all AML rules."""
    data = supabase.table("rules").select("*").execute()
    return jsonify(data.data)


@app.route("/rules/<tenant_code>", methods=["GET"])
def get_rules_for_tenant(tenant_code):
    """
    Returns AML rules mapped to a specific tenant via rulestenants table.
    Example: /rules/SG
    """
    try:
        tenant_data = supabase.table("tenants").select("id").eq("tenant_code", tenant_code).execute().data
        if not tenant_data:
            return jsonify({"error": f"Tenant '{tenant_code}' not found"}), 404
        tenant_id = tenant_data[0]["id"]

        rule_mappings = (
            supabase.table("rulestenants")
            .select("rules(rule_code, rule_name, description)")
            .eq("tenant_id", tenant_id)
            .execute()
        )
        return jsonify([r["rules"] for r in rule_mappings.data if r.get("rules")])

    except Exception as e:
        print(f"❌ Error fetching rules for tenant {tenant_code}: {e}")
        return jsonify({"error": str(e)}), 500


@app.route("/rules", methods=["POST"])
def add_rule():
    """Add a new AML rule (admin use)."""
    payload = request.json
    result = supabase.table("rules").insert(payload).execute()
    return jsonify(result.data), 201


# =========================================================
# TENANTS ENDPOINTS
# =========================================================
@app.route("/tenants", methods=["GET"])
def get_tenants():
    """Return all tenants for dropdown selection."""
    data = supabase.table("tenants").select("*").execute()
    return jsonify(data.data)


@app.route("/tenants", methods=["POST"])
def add_tenant():
    """Add a new tenant (admin use)."""
    payload = request.json
    result = supabase.table("tenants").insert(payload).execute()
    return jsonify(result.data), 201


# =========================================================
# TRANSACTIONS ENDPOINTS
# =========================================================
@app.route("/transactions", methods=["GET"])
def get_transactions():
    """Return all transactions."""
    data = supabase.table("transactions").select("*").limit(20).execute()
    return jsonify(data.data)


@app.route("/transactions", methods=["POST"])
def add_transaction():
    """Add a new transaction manually (optional)."""
    payload = request.json
    result = supabase.table("transactions").insert(payload).execute()
    return jsonify(result.data), 201


@app.route("/generate_transactions", methods=["POST"])
def generate_transactions():
    """
    Generate AML transactions dynamically for POS and NEG scenarios.
    Exports to a .txt file in Actimize-style format.

    JSON body example:
    {
        "tenant_code": "SG",
        "transaction_date": "2025-10-16",
        "scenario": "POS",
        "rule_codes": ["AML-TRX-ALL-ALL-A01-FTR", "AML-XFER-ALL-D-04"]
    }
    """
    try:
        data = request.get_json()
        tenant_code = data.get("tenant_code")
        transaction_date = data.get("transaction_date")
        scenario = data.get("scenario", "POS").upper()
        scenario_text = "positive" if scenario == "POS" else "negative"
        rule_codes = data.get("rule_codes", [])

        if not tenant_code or not rule_codes:
            return jsonify({"error": "tenant_code and rule_codes are required"}), 400

        os.makedirs("transactions", exist_ok=True)
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        filename = f"transactions/transactions_{tenant_code}_{timestamp}.txt"

        tenant_data = supabase.table("tenants").select("currency_code").eq("tenant_code", tenant_code).execute().data
        currency = tenant_data[0]["currency_code"] if tenant_data and tenant_data[0].get("currency_code") else "SGD"

        sources_data = supabase.table("banking_sources").select("id").execute().data
        banking_sources = [s["id"] for s in sources_data] if sources_data else ["RBK"]

        transactions = []

        with open(filename, "w", encoding="utf-8") as file:
            for rule_code in rule_codes:
                # for rule 5
                if rule_code == "AML-ATM-TH--ALL-E-E05-FTR":
                    threshold_data = (
                        supabase.table("thresholds")
                        .select("count, period_hours")
                        .eq("rule_id", supabase.table("rules").select("id").eq("rule_code", rule_code).execute().data[0]["id"])
                        .execute()
                        .data
                    )
                    withdrawal_count = threshold_data[0]["count"] if threshold_data else 3
                    period_hours = threshold_data[0].get("period_hours", 1) if threshold_data else 1

                    source_system = random.choice(banking_sources)  
                    from_country = tenant_code
                    base_date = datetime.strptime(transaction_date, "%Y-%m-%d")

                    for i in range(withdrawal_count):
                        txn_id = generate_transaction_id()
                        # for POS: withdrawals between 23:00 and 01:00 (same night)
                        if scenario == "POS":
                            base_hour = 23  
                            txn_time_obj = datetime(
                                base_date.year,
                                base_date.month,
                                base_date.day,
                                base_hour,
                                random.randint(0, 59),
                                random.randint(0, 59),
                            )
                            txn_time_str = txn_time_obj.strftime("%H%M%S")

                        # for NEG: spread withdrawals randomly throughout the day
                        else:
                            random_hour = random.randint(6, 22)  
                            txn_time_obj = datetime(
                                base_date.year,
                                base_date.month,
                                base_date.day,
                                random_hour,
                                random.randint(0, 59),
                                random.randint(0, 59),
                            )
                            txn_time_str = txn_time_obj.strftime("%H%M%S")

                        txn_date_str = base_date.strftime("%Y%m%d")
                        txn_date_display = base_date.strftime("%Y-%m-%d")
                        rand7 = str(random.randint(1000000, 9999999)).zfill(7)
                        amount = get_amount_for_rule(rule_code, scenario)
                        dynamic_tag = f"{from_country}NATXN{random.randint(10,99)}"

                        line = (
                            f"{tenant_code}{txn_date_str.replace('-', '')}{txn_id}"
                            f"~##~{tenant_code}"
                            f"~##~{tenant_code}{txn_time_str}{rand7}{currency}"
                            f"~##~{amount}"
                            f"~##~~##~{scenario_text}{rule_code}{txn_date_str.replace('-', '')}"
                            + "~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~TCOECDGEN"
                            + f"~##~~##~~##~{dynamic_tag}"
                            + f"~##~~##~{txn_date_str.replace('-', '')}{txn_time_str}"
                            + f"~##~UOB~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~{amount}"
                            f"~##~{currency}~##~~##~~##~~##~~##~~##~1~##~~##~~##~~##~~##~~##~~##~{source_system}~##~~##~110~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~{from_country}-NA~##~~##~~##~~##~~##~~##~{random.randint(4000,9999)}~##~~##~~##~~##~~##~C~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~"
                        )

                        file.write(line + "\n")

                        transactions.append({
                            "tenant_code": tenant_code,
                            "transaction_date": txn_date_display,
                            "transaction_ref": txn_id,
                            "rule_code": rule_code,
                            "amount": amount,
                            "currency_code": currency,
                            "banking_source": source_system,
                            "from_country": from_country,
                            "transaction_time": txn_time_str
                        })
                    continue

                # for rule 3
                elif rule_code == "AML-ATM-ALL-ALL-C-C03-FTR":
                    threshold_data = (
                        supabase.table("thresholds")
                        .select("min_withdrawals, period_days")
                        .eq("rule_id", supabase.table("rules").select("id").eq("rule_code", rule_code).execute().data[0]["id"])
                        .execute()
                        .data
                    )
                    withdrawal_count = threshold_data[0]["min_withdrawals"] if threshold_data else 3
                    period_days = threshold_data[0]["period_days"] if threshold_data and threshold_data[0].get("period_days") else 3

                    source_system = random.choice(banking_sources)  
                    from_country = tenant_code
                    base_date = datetime.strptime(transaction_date, "%Y-%m-%d")

                    if scenario == "POS":
                        day_gap = 1

                    else:
                        # break pattern - non-consecutive days + lesser than $5k 
                        day_gap = random.randint(2, 4)  

                    for i in range(withdrawal_count):

                        # to increment transaction date by 1 each time
                        txn_date_obj = base_date + timedelta(days=i * day_gap)
                        txn_date_str = txn_date_obj.strftime("%Y%m%d")
                        txn_date_display = txn_date_obj.strftime("%Y-%m-%d")

                        txn_id = generate_transaction_id()
                        txn_time = datetime.now().strftime("%H%M%S")
                        rand7 = str(random.randint(1000000, 9999999)).zfill(7)
                        amount = get_amount_for_rule(rule_code, scenario)
                        dynamic_tag = f"{from_country}NATXN{random.randint(10,99)}"

                        line = (
                            f"{tenant_code}{txn_date_str.replace('-', '')}{txn_id}"
                            f"~##~{tenant_code}"
                            f"~##~{tenant_code}{txn_time}{rand7}{currency}"
                            f"~##~{amount}"
                            f"~##~~##~{scenario_text}{rule_code}{txn_date_str.replace('-', '')}"
                            + "~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~TCOECDGEN"
                            + f"~##~~##~~##~{dynamic_tag}"
                            + f"~##~~##~{txn_date_str.replace('-', '')}{txn_time}"
                            + f"~##~UOB~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~{amount}"
                            f"~##~{currency}~##~~##~~##~~##~~##~~##~1~##~~##~~##~~##~~##~~##~~##~{source_system}~##~~##~110~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~{from_country}-NA~##~~##~~##~~##~~##~~##~{random.randint(4000,9999)}~##~~##~~##~~##~~##~C~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~"
                        )

                        file.write(line + "\n")

                        transactions.append({
                            "tenant_code": tenant_code,
                            "transaction_date": txn_date_display,
                            "transaction_ref": txn_id,
                            "rule_code": rule_code,
                            "amount": amount,
                            "currency_code": currency,
                            "banking_source": source_system,
                            "from_country": from_country,
                        })
                    continue

                # for rule 4
                elif rule_code == "AML-TRX-ALL-ALL-D-D04-FTR":
                    threshold_data = (
                        supabase.table("thresholds")
                        .select("count")
                        .eq("rule_id", supabase.table("rules").select("id").eq("rule_code", rule_code).execute().data[0]["id"])
                        .execute()
                        .data
                    )
                    
                    if scenario == "POS":
                        txn_count = threshold_data[0]["count"] if threshold_data else 10
                    
                    else:
                        txn_count = random.randint(3, 8)
                        
                    source_system = random.choice(banking_sources)  
                    from_country = tenant_code
                    to_country = get_country_for_rule(rule_code, scenario)

                    for i in range(txn_count):
                        txn_id = generate_transaction_id()
                        txn_time = datetime.now().strftime("%H%M%S")
                        rand7 = str(random.randint(1000000, 9999999)).zfill(7)
                        amount = get_amount_for_rule(rule_code, scenario)
                        dynamic_tag = f"{from_country}{to_country}TXN{random.randint(10,99)}"

                        line = (
                            f"{tenant_code}{transaction_date.replace('-', '')}{txn_id}"
                            f"~##~{tenant_code}"
                            f"~##~{tenant_code}{txn_time}{rand7}{currency}"
                            f"~##~{amount}"
                            f"~##~~##~{scenario_text}{rule_code}{transaction_date.replace('-', '')}"
                            + "~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~TCOECDGEN"
                            + f"~##~~##~~##~{dynamic_tag}"
                            + f"~##~~##~{transaction_date.replace('-', '')}{txn_time}"
                            + f"~##~UOB~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~{amount}"
                            f"~##~{currency}~##~~##~~##~~##~~##~~##~1~##~~##~~##~~##~~##~~##~~##~{source_system}~##~~##~110~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~{from_country}-{to_country}~##~~##~~##~~##~~##~~##~{random.randint(4000,9999)}~##~~##~~##~~##~~##~C~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~"
                        )

                        file.write(line + "\n")

                        transactions.append({
                            "tenant_code": tenant_code,
                            "transaction_date": transaction_date,
                            "transaction_ref": txn_id,
                            "rule_code": rule_code,
                            "amount": amount,
                            "currency_code": currency,
                            "banking_source": source_system,
                            "from_country": from_country,
                            "to_country": to_country
                        })
                    continue
                
                # for rules 1 and 2
                txn_id = generate_transaction_id()
                txn_time = datetime.now().strftime("%H%M%S")
                rand7 = str(random.randint(1000000, 9999999)).zfill(7)
                from_country = tenant_code
                to_country = get_country_for_rule(rule_code, scenario)
                amount = get_amount_for_rule(rule_code, scenario)
                source_system = random.choice(banking_sources)
                dynamic_tag = f"{from_country}{to_country}TXN{random.randint(10,99)}"

                line = (
                    f"{tenant_code}{transaction_date.replace('-', '')}{txn_id}"
                    f"~##~{tenant_code}"
                    f"~##~{tenant_code}{txn_time}{rand7}{currency}"
                    f"~##~{amount}"
                    f"~##~~##~{scenario_text}{rule_code}{transaction_date.replace('-', '')}"
                    + "~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~TCOECDGEN"
                    + f"~##~~##~~##~{dynamic_tag}"
                    + f"~##~~##~{transaction_date.replace('-', '')}{txn_time}"
                    + f"~##~UOB~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~{amount}"
                    f"~##~{currency}~##~~##~~##~~##~~##~~##~1~##~~##~~##~~##~~##~~##~~##~{source_system}~##~~##~110~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~{from_country}-{to_country}~##~~##~~##~~##~~##~~##~{random.randint(4000,9999)}~##~~##~~##~~##~~##~C~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~~##~"
                )

                file.write(line + "\n")

                transactions.append({
                    "tenant_code": tenant_code,
                    "transaction_date": transaction_date,
                    "transaction_ref": txn_id,
                    "rule_code": rule_code,
                    "amount": amount,
                    "currency_code": currency,
                    "banking_source": source_system,
                    "from_country": from_country,
                    "to_country": to_country
                })

        # write a small metadata JSON file next to the generated TXT so the frontend can list/download easily
        try:
            metadata = {
                "filename": os.path.basename(filename),
                "filepath": filename,
                "tenant_code": tenant_code,
                "scenario": scenario,
                "scenario_text": scenario_text,
                "rule_codes": rule_codes,
                "transaction_date": transaction_date,
                "generated_at": datetime.now().isoformat(),
                "record_count": len(transactions),
                "size_bytes": os.path.getsize(filename) if os.path.exists(filename) else 0
            }
            metadata_filename = os.path.splitext(filename)[0] + ".json"
            with open(metadata_filename, "w", encoding="utf-8") as mfile:
                json.dump(metadata, mfile, ensure_ascii=False, indent=2)
        except Exception as meta_err:
            print(f"⚠️ Warning writing metadata file: {meta_err}")

        return jsonify({
            "message": f"✅ Generated {len(transactions)} transactions for {tenant_code} ({scenario_text})",
            "export_file": filename,
            "metadata_file": metadata_filename if 'metadata_filename' in locals() else None,
            "transactions": transactions
        })

    except Exception as e:
        print(f"❌ Error generating transactions: {e}")
        return jsonify({"error": str(e)}), 500


@app.route("/download/<path:filename>", methods=["GET"])
def download_file(filename):
    """
    Allows frontend to download generated transaction files.
    Example: /download/transactions_SG_20251018_134512.txt
    """
    try:
        directory = os.path.join(os.getcwd(), "transactions")
        # safety: ensure requested file exists in transactions directory
        safe_path = os.path.normpath(os.path.join(directory, filename))
        if not safe_path.startswith(os.path.normpath(directory)):
            return jsonify({"error": "Invalid filename or path"}), 400
        if not os.path.exists(safe_path):
            return jsonify({"error": "File not found"}), 404
        return send_from_directory(directory, filename, as_attachment=True)
    except Exception as e:
        print(f"❌ Error sending file: {e}")
        return jsonify({"error": str(e)}), 500


@app.route("/transactions/files", methods=["GET"])
def list_transaction_files():
    """
    List generated transaction files with metadata if available.
    Returns an array of metadata objects read from accompanying .json files or
    basic file info if metadata is missing.
    """
    try:
        print(f"[Server] /transactions/files called from {request.remote_addr} headers={dict(request.headers)}")
        directory = os.path.join(os.getcwd(), "transactions")
        os.makedirs(directory, exist_ok=True)

        files = []
        for fname in sorted(os.listdir(directory), reverse=True):
            fpath = os.path.join(directory, fname)
            if os.path.isdir(fpath):
                continue

            if fname.lower().endswith('.json'):
                # skip metadata json files from listing; we'll return the corresponding txt entries
                continue

            entry = {
                "filename": fname,
                "filepath": fpath,
                "size_bytes": os.path.getsize(fpath),
                "modified_at": datetime.fromtimestamp(os.path.getmtime(fpath)).isoformat()
            }

            # try to find metadata JSON next to file
            meta_path = os.path.splitext(fpath)[0] + ".json"
            if os.path.exists(meta_path):
                try:
                    with open(meta_path, 'r', encoding='utf-8') as mf:
                        meta = json.load(mf)
                    # merge metadata but keep filename/filepath/size/modified from filesystem
                    entry.update(meta)
                except Exception as me:
                    print(f"⚠️ Could not read metadata for {fname}: {me}")

            files.append(entry)

        return jsonify(files)
    except Exception as e:
        print(f"❌ Error listing transaction files: {e}")
        return jsonify({"error": str(e)}), 500


@app.route("/transactions/files/<path:filename>", methods=["DELETE"])
def delete_transaction_file(filename):
    """
    Delete a single export file and its metadata JSON if present.
    Example: DELETE /transactions/files/transactions_SG_20251018_173351.txt
    """
    try:
        directory = os.path.join(os.getcwd(), "transactions")
        safe_path = os.path.normpath(os.path.join(directory, filename))
        if not safe_path.startswith(os.path.normpath(directory)):
            return jsonify({"error": "Invalid filename or path"}), 400
        if not os.path.exists(safe_path):
            return jsonify({"error": "File not found"}), 404

        # remove the file
        os.remove(safe_path)

        # remove accompanying metadata file if exists
        meta_path = os.path.splitext(safe_path)[0] + ".json"
        if os.path.exists(meta_path):
            try:
                os.remove(meta_path)
            except Exception as me:
                print(f"⚠️ Warning deleting metadata file {meta_path}: {me}")

        print(f"✅ Deleted file: {safe_path}")
        return jsonify({"message": "Deleted", "filename": filename}), 200
    except Exception as e:
        print(f"❌ Error deleting file {filename}: {e}")
        return jsonify({"error": str(e)}), 500


@app.route("/transactions/files", methods=["DELETE"])
def delete_all_transaction_files():
    """
    Delete all export files and their metadata in the transactions folder.
    WARNING: destructive - used for clearing generated test data.
    """
    try:
        directory = os.path.join(os.getcwd(), "transactions")
        if not os.path.exists(directory):
            return jsonify({"deleted_count": 0}), 200

        deleted = 0
        for fname in os.listdir(directory):
            fpath = os.path.join(directory, fname)
            if os.path.isdir(fpath):
                continue
            # only delete txt and json files generated by the system
            if fname.lower().endswith('.txt') or fname.lower().endswith('.json'):
                try:
                    os.remove(fpath)
                    deleted += 1
                except Exception as e:
                    print(f"⚠️ Could not delete {fpath}: {e}")

        print(f"✅ Deleted {deleted} files from {directory}")
        return jsonify({"deleted_count": deleted}), 200
    except Exception as e:
        print(f"❌ Error deleting all transaction files: {e}")
        return jsonify({"error": str(e)}), 500


if __name__ == "__main__":
    print("✅ Flask server connected and running at http://127.0.0.1:5000")
    app.run(debug=True)
