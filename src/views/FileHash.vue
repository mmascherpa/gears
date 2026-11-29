<template>
  <div>
    <ToolPageHeader
      title="File Hash"
      description="Generate and verify checksums of files and text"
      icon="mdi-pound"
      avatar-color="primary" />

    <!-- Tier 1: Educational Panel -->
    <LearnMorePanel
      title="What is a hash?"
      storage-key="slurm-help-file-hash"
    >
      <p class="mb-2">
        A <strong>hash</strong> (or checksum) is a short fingerprint computed from the content of a file or text.
        The same content always gives the same hash, and changing even one byte gives a completely different one.
      </p>
      <ul class="ml-4 mb-2">
        <li><strong>Verify downloads</strong> - compare a file's hash with the one its publisher lists</li>
        <li><strong>Check copies</strong> - confirm a file is unchanged after copying, encrypting and decrypting</li>
        <li><strong>Not encryption</strong> - a hash cannot be reversed, and no password is involved</li>
      </ul>
      <EducationalAlert title="MD5 and SHA-1" type="warning" spacing="mt-3">
        Both are broken: someone can craft two different files with the same hash. Use them only to check
        against a checksum that is published that way, and prefer SHA-256 for anything new.
      </EducationalAlert>
      <EducationalAlert title="Text hashes" type="info" spacing="mt-3">
        Text is hashed as UTF-8 with no trailing newline. <code>echo "abc" | sha256sum</code> adds one, so compare
        with <code>echo -n "abc" | sha256sum</code> or <code>printf '%s' "abc" | sha256sum</code>.
      </EducationalAlert>

      <div class="text-caption text-medium-emphasis mt-3">
        <strong>Learn more:</strong>
        <a href="https://en.wikipedia.org/wiki/Cryptographic_hash_function" target="_blank" rel="noopener noreferrer" class="text-info">
          Wikipedia: Cryptographic hash function
        </a>
        •
        <a href="https://www.gnu.org/software/coreutils/manual/html_node/sha2-utilities.html" target="_blank" rel="noopener noreferrer" class="text-info">
          GNU sha256sum
        </a>
      </div>
      <div class="text-caption text-medium-emphasis mt-2">
        <strong>Technical:</strong> Files are read in 4 MB chunks in a background worker, so every selected algorithm
        is computed in one pass. Files up to {{ maxFileSize }}. Downloaded checksum lists work with
        <code>sha256sum -c</code> and its MD5/SHA-1/SHA-512 equivalents.
      </div>
    </LearnMorePanel>

    <!-- Algorithms -->
    <v-card class="mb-4">
      <v-card-title class="bg-surface-variant">
        <v-icon icon="mdi-cog-outline" class="mr-2"></v-icon>
        Algorithms
      </v-card-title>
      <v-card-text class="pa-4">
        <v-chip-group
          v-model="selectedAlgorithms"
          multiple
          mandatory
          column
          data-testid="algorithm-chips">
          <v-chip
            v-for="algorithm in HASH_ALGORITHMS"
            :key="algorithm.id"
            :value="algorithm.id"
            :color="algorithm.legacy ? 'warning' : 'primary'"
            :data-testid="`algorithm-${algorithm.id}`"
            filter
            variant="outlined">
            {{ algorithm.label }}
            <v-icon v-if="algorithm.legacy" icon="mdi-alert" end size="small"></v-icon>
          </v-chip>
        </v-chip-group>
        <div class="text-caption text-medium-emphasis mt-1">
          MD5 and SHA-1 are for checking legacy checksums only.
        </div>
      </v-card-text>
    </v-card>

    <!-- Text Hashing -->
    <v-card class="mb-4">
      <v-card-title class="bg-surface-variant">
        <v-icon icon="mdi-text" class="mr-2"></v-icon>
        Text Hashing
      </v-card-title>
      <v-card-text class="pa-4">
        <TextInputWithActions
          v-model="plainText"
          label="Text to hash"
          placeholder="Enter or paste text"
          :rows="3"
          :show-paste="true"
          :show-clear="true"
          :show-copy="false"
          row-class="mb-4"
          test-id="text-input"
          @paste="handlePaste"
          @clear="handleClearText"
          @input="scheduleTextHash" />

        <HashResultList
          v-if="plainText"
          :algorithms="selectedAlgorithms"
          :hashes="textHashes"
          :matched="highlightsFor(TEXT_RESULT_NAME).matched"
          :mismatched="highlightsFor(TEXT_RESULT_NAME).mismatched"
          test-id="text-hashes"
          @copied="(message) => showSnackbar(message, 'success')"
          @error="(message) => showSnackbar(message, 'error')" />
      </v-card-text>
    </v-card>

    <!-- File Hashing -->
    <v-card class="mb-4">
      <v-card-title class="bg-surface-variant">
        <v-icon icon="mdi-file" class="mr-2"></v-icon>
        File Hashing
      </v-card-title>
      <v-card-text class="pa-4">
        <FileUpload
          v-model="selectedFiles"
          multiple
          label="Select one or more files"
          accept="*/*"
          :hint="`Any file type (up to ${maxFileSize} each)`" />

        <!-- Progress -->
        <div v-if="isHashing" class="mt-4" data-testid="hash-progress">
          <div class="d-flex align-center mb-1">
            <span class="text-body-2">
              {{ progressPercent }}%
              <template v-if="progress.fileCount > 1">· file {{ progress.fileIndex + 1 }} of {{ progress.fileCount }}</template>
              · {{ formatFileSize(progress.bytesHashed) }} / {{ formatFileSize(progress.totalBytes) }}
            </span>
            <v-spacer></v-spacer>
            <v-btn size="small" variant="text" color="error" data-testid="cancel-hashing" @click="cancelHashing">
              <v-icon start>mdi-close</v-icon>
              Cancel
            </v-btn>
          </div>
          <v-progress-linear :model-value="progressPercent" color="primary" height="8" rounded></v-progress-linear>
        </div>

        <v-alert
          v-if="wasCancelled"
          type="info"
          variant="tonal"
          density="compact"
          class="mt-4">
          Hashing cancelled.
          <template #append>
            <v-btn size="small" variant="text" data-testid="restart-hashing" @click="startFileHashing">
              <v-icon start>mdi-refresh</v-icon>
              Hash again
            </v-btn>
          </template>
        </v-alert>

        <!-- Identical files -->
        <v-alert
          v-for="group in identicalGroups"
          :key="group.join('/')"
          type="info"
          variant="tonal"
          density="compact"
          class="mt-4"
          data-testid="identical-files">
          <strong>Identical content:</strong> {{ group.join(', ') }}
        </v-alert>

        <!-- Results -->
        <div
          v-for="result in fileResults"
          :key="result.key"
          class="file-result mt-4"
          data-testid="file-result">
          <div class="d-flex align-center mb-1">
            <v-icon icon="mdi-file" size="small" class="mr-2"></v-icon>
            <span class="text-body-1 font-weight-medium file-name">{{ result.name }}</span>
            <span class="text-caption text-medium-emphasis ml-2 text-no-wrap">{{ formatFileSize(result.size) }}</span>
          </div>
          <v-alert v-if="result.error" type="error" variant="tonal" density="compact">
            {{ result.error }}
          </v-alert>
          <HashResultList
            v-else
            :algorithms="selectedAlgorithms"
            :hashes="result.hashes"
            :matched="highlightsFor(result.name).matched"
            :mismatched="highlightsFor(result.name).mismatched"
            :pending-text="wasCancelled ? 'Cancelled' : 'Computing…'"
            test-id="file-hashes"
            @copied="(message) => showSnackbar(message, 'success')"
            @error="(message) => showSnackbar(message, 'error')" />
        </div>

        <!-- Export -->
        <div v-if="hashedFiles.length > 0" class="d-flex justify-end mt-4">
          <v-menu location="bottom end">
            <template v-slot:activator="{ props: menuProps }">
              <v-btn v-bind="menuProps" color="primary" variant="tonal" data-testid="download-checksums">
                <v-icon start>mdi-download</v-icon>
                Download checksums
                <v-icon end>mdi-menu-down</v-icon>
              </v-btn>
            </template>
            <v-list density="compact">
              <v-list-item
                v-for="algorithm in exportableAlgorithms"
                :key="algorithm.id"
                :title="algorithm.sumsFile"
                :subtitle="algorithm.label"
                :data-testid="`download-${algorithm.id}`"
                @click="downloadChecksums(algorithm)">
              </v-list-item>
            </v-list>
          </v-menu>
        </div>
      </v-card-text>
    </v-card>

    <!-- Verify -->
    <v-card class="mb-4">
      <v-card-title class="bg-surface-variant">
        <v-icon icon="mdi-shield-check" class="mr-2"></v-icon>
        Verify
      </v-card-title>
      <v-card-text class="pa-4">
        <TextInputWithActions
          v-model="expectedInput"
          label="Expected hash or checksum list"
          placeholder="Paste a hash, a line such as 'hash  file.iso', or a SHA256SUMS file"
          :rows="3"
          :show-paste="true"
          :show-clear="true"
          :show-copy="false"
          textarea-class="monospace-output"
          test-id="expected-input"
          @paste="handlePasteExpected"
          @clear="expectedInput = ''" />

        <div class="d-flex align-center mt-2">
          <v-btn size="small" variant="text" data-testid="open-checksum-file" @click="checksumFileInput.click()">
            <v-icon start>mdi-folder</v-icon>
            Open checksum file
          </v-btn>
          <input
            ref="checksumFileInput"
            type="file"
            class="d-none"
            data-testid="checksum-file-input"
            @change="loadChecksumFile">
        </div>

        <v-alert
          v-if="verificationSummary"
          :type="verificationSummary.type"
          variant="tonal"
          class="mt-3"
          data-testid="verify-result">
          <div class="font-weight-medium">{{ verificationSummary.title }}</div>
          <div v-if="verificationSummary.detail" class="text-body-2">{{ verificationSummary.detail }}</div>
          <ul v-if="verificationSummary.lines.length" class="text-body-2 ml-4 mt-1">
            <li v-for="line in verificationSummary.lines" :key="line">{{ line }}</li>
          </ul>
        </v-alert>
      </v-card-text>
    </v-card>

    <SharedSnackbar
      v-model="snackbar"
      :text="snackbarText"
      :color="snackbarColor" />
  </div>
</template>

<script>
import { computed, ref, watch } from 'vue';
import {
  HASH_ALGORITHMS,
  findIdenticalFiles,
  formatChecksumList,
  getAlgorithm,
  hashText,
  orderAlgorithmIds,
  parseChecksumList,
  verifyChecksums
} from '@/utils/hashing';
import { downloadFile } from '@/utils/fileDownload';
import { FILE_SIZE_LIMITS, formatFileSize } from '@/utils/fileSizeValidator';
import { useClipboard } from '@/composables/useClipboard';
import { useDebounce } from '@/composables/useDebounce';
import { useHashWorker } from '@/composables/useHashWorker';
import { usePreferences } from '@/composables/usePreferences';
import { useSnackbar } from '@/composables/useSnackbar';
import EducationalAlert from '@/components/EducationalAlert.vue';
import FileUpload from '@/components/FileUpload.vue';
import HashResultList from '@/components/HashResultList.vue';
import LearnMorePanel from '@/components/LearnMorePanel.vue';
import SharedSnackbar from '@/components/SharedSnackbar.vue';
import TextInputWithActions from '@/components/TextInputWithActions.vue';
import ToolPageHeader from '@/components/ToolPageHeader.vue';

// Name used for the text input when matching expected hashes
const TEXT_RESULT_NAME = '\u0000text';
// Checksum files are small; refuse anything that is clearly not one
const MAX_CHECKSUM_FILE_SIZE = 1024 * 1024;

export default {
  name: 'FileHash',
  components: {
    EducationalAlert,
    FileUpload,
    HashResultList,
    LearnMorePanel,
    SharedSnackbar,
    TextInputWithActions,
    ToolPageHeader
  },
  setup() {
    // Composables
    const { snackbar, snackbarText, snackbarColor, showSnackbar } = useSnackbar();
    const { pasteFromClipboard } = useClipboard();
    const { preferences } = usePreferences('file-hash', {
      md5: false,
      sha1: false,
      sha256: true,
      sha512: false
    });

    // Algorithm selection (one boolean preference per algorithm)
    const selectedAlgorithms = computed({
      get: () => {
        const ids = orderAlgorithmIds(HASH_ALGORITHMS.filter((a) => preferences[a.id]).map((a) => a.id));
        return ids.length > 0 ? ids : ['sha256'];
      },
      set: (ids) => {
        HASH_ALGORITHMS.forEach((algorithm) => {
          preferences[algorithm.id] = ids.includes(algorithm.id);
        });
      }
    });

    // ==================== TEXT ====================
    const plainText = ref('');
    const textHashes = ref({});
    let textRun = 0;

    const hashCurrentText = async () => {
      const run = ++textRun;
      if (!plainText.value) {
        textHashes.value = {};
        return;
      }
      try {
        const hashes = await hashText(plainText.value, selectedAlgorithms.value);
        if (run === textRun) textHashes.value = hashes;
      } catch (error) {
        console.error('Text hashing error:', error);
        showSnackbar('❌ Failed to hash text', 'error');
      }
    };

    // Debounced hashing (350ms for non-crypto text operations)
    const { debounce: debouncedTextHash } = useDebounce(hashCurrentText, 350);

    const scheduleTextHash = () => {
      textHashes.value = {};
      debouncedTextHash();
    };

    const handleClearText = () => {
      plainText.value = '';
      textHashes.value = {};
      textRun++;
    };

    const handlePaste = async () => {
      await pasteFromClipboard(
        (pastedText, message) => {
          plainText.value = pastedText;
          showSnackbar(message, 'success');
          scheduleTextHash();
        },
        (message) => showSnackbar(message, 'error')
      );
    };

    // ==================== FILES ====================
    const selectedFiles = ref([]);
    const fileResults = ref([]);
    const wasCancelled = ref(false);
    let resultKey = 0;

    const {
      isLoading: isHashing,
      progress,
      progressPercent,
      hashFiles,
      cancel
    } = useHashWorker(
      (index, hashes) => {
        if (fileResults.value[index]) fileResults.value[index].hashes = hashes;
      },
      (message, index) => {
        console.error('File hashing error:', message);
        if (fileResults.value[index]) fileResults.value[index].error = 'Could not read this file.';
        showSnackbar('❌ Failed to hash a file', 'error');
      }
    );

    const startFileHashing = () => {
      wasCancelled.value = false;
      fileResults.value = selectedFiles.value.map((file) => ({
        key: ++resultKey,
        name: file.name,
        size: file.size,
        hashes: {},
        error: ''
      }));
      hashFiles(selectedFiles.value, selectedAlgorithms.value);
    };

    const cancelHashing = () => {
      cancel();
      wasCancelled.value = true;
    };

    const hashedFiles = computed(() => fileResults.value.filter((r) => Object.keys(r.hashes).length > 0));
    const identicalGroups = computed(() => findIdenticalFiles(hashedFiles.value));
    const exportableAlgorithms = computed(() => selectedAlgorithms.value
      .filter((id) => hashedFiles.value.some((r) => r.hashes[id]))
      .map(getAlgorithm));

    const downloadChecksums = (algorithm) => {
      const rows = hashedFiles.value
        .filter((r) => r.hashes[algorithm.id])
        .map((r) => ({ fileName: r.name, hash: r.hashes[algorithm.id] }));
      downloadFile(new Blob([formatChecksumList(rows)], { type: 'text/plain' }), algorithm.sumsFile);
      showSnackbar(`✓ ${algorithm.sumsFile} downloaded`, 'success');
    };

    watch(selectedFiles, () => {
      if (selectedFiles.value.length > 0) {
        startFileHashing();
      } else {
        cancel();
        wasCancelled.value = false;
        fileResults.value = [];
      }
    });

    watch(selectedAlgorithms, (now, before) => {
      if (now.join() === before.join()) return;
      if (plainText.value) hashCurrentText();
      if (selectedFiles.value.length > 0) startFileHashing();
    });

    // ==================== VERIFY ====================
    const expectedInput = ref('');
    const checksumFileInput = ref(null);

    const handlePasteExpected = async () => {
      await pasteFromClipboard(
        (pastedText, message) => {
          expectedInput.value = pastedText;
          showSnackbar(message, 'success');
        },
        (message) => showSnackbar(message, 'error')
      );
    };

    const loadChecksumFile = async (event) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) return;
      if (file.size > MAX_CHECKSUM_FILE_SIZE) {
        showSnackbar(`❌ ${file.name} is too large to be a checksum file`, 'error');
        return;
      }
      try {
        expectedInput.value = await file.text();
        showSnackbar(`✓ Loaded ${file.name}`, 'success');
      } catch (error) {
        console.error('Checksum file read error:', error);
        showSnackbar('❌ Failed to read checksum file', 'error');
      }
    };

    const parsedExpected = computed(() => parseChecksumList(expectedInput.value));

    // Turn on any algorithm an expected hash needs, so it can be checked. Debounced so
    // typing a SHA-256 by hand does not turn on MD5 and SHA-1 at 32 and 40 characters.
    const enableNeededAlgorithms = () => {
      const { entries } = parsedExpected.value;
      const needed = orderAlgorithmIds(entries.map((e) => e.algorithm).filter(Boolean))
        .filter((id) => !selectedAlgorithms.value.includes(id));
      if (needed.length > 0) {
        selectedAlgorithms.value = [...selectedAlgorithms.value, ...needed];
        const labels = needed.map((id) => getAlgorithm(id).label).join(', ');
        showSnackbar(`${labels} turned on to check the expected hash`, 'info');
      }
    };
    const { debounce: debouncedEnableNeeded } = useDebounce(enableNeededAlgorithms, 350);
    watch(parsedExpected, () => debouncedEnableNeeded());

    const verificationTargets = computed(() => {
      const targets = fileResults.value.map((r) => ({ name: r.name, hashes: r.hashes }));
      if (plainText.value) targets.push({ name: TEXT_RESULT_NAME, hashes: textHashes.value });
      return targets;
    });

    const verification = computed(() => verifyChecksums(parsedExpected.value.entries, verificationTargets.value));

    const highlightsFor = (name) => {
      const matched = [];
      const mismatched = [];
      for (const check of verification.value) {
        if (check.matchedNames.includes(name)) matched.push(check.entry.algorithm);
        else if (check.status === 'mismatch' && check.checkedNames.includes(name)) mismatched.push(check.entry.algorithm);
      }
      return { matched, mismatched };
    };

    const describe = (name) => (name === TEXT_RESULT_NAME ? 'the text' : name);
    const labelOf = (check) => getAlgorithm(check.entry.algorithm)?.label;

    const verificationSummary = computed(() => {
      const { entries, invalidLines } = parsedExpected.value;
      if (entries.length === 0) {
        return invalidLines > 0
          ? { type: 'warning', title: 'Not a hash', detail: 'Enter hexadecimal characters, a checksum line or a checksum list.', lines: [] }
          : null;
      }

      const checks = verification.value;
      if (checks.length === 1) {
        const [check] = checks;
        const label = labelOf(check);
        switch (check.status) {
          case 'match':
            return { type: 'success', title: `Match: ${label} of ${check.matchedNames.map(describe).join(', ')}`, detail: '', lines: [] };
          case 'mismatch':
            return {
              type: 'error',
              title: `No match: the ${label} of ${check.checkedNames.map(describe).join(', ')} is different`,
              detail: 'The file may be corrupted, tampered with, or not the one the hash was published for.',
              lines: []
            };
          case 'not-hashed':
            return { type: 'info', title: `${check.entry.fileName} has not been hashed`, detail: 'Select that file above to check it.', lines: [] };
          case 'unknown-algorithm':
            return {
              type: 'warning',
              title: `Not a supported hash (${check.entry.hash.length} hexadecimal characters)`,
              detail: `Supported: ${HASH_ALGORITHMS.map((a) => `${a.label} (${a.hexLength})`).join(', ')}.`,
              lines: []
            };
          default:
            return { type: 'info', title: `Expected ${label} hash entered`, detail: 'Hash a file or enter text to check it.', lines: [] };
        }
      }

      // Checksum list
      const count = (status) => checks.filter((c) => c.status === status).length;
      const matches = count('match');
      const mismatches = count('mismatch');
      const notHashed = count('not-hashed');
      const pending = count('pending');
      const parts = [
        matches && `${matches} match`,
        mismatches && `${mismatches} do not match`,
        pending && `${pending} waiting to be hashed`,
        notHashed && `${notHashed} listed files not selected`
      ].filter(Boolean);
      const lines = checks
        .filter((c) => c.status === 'match' || c.status === 'mismatch')
        .map((c) => `${c.status === 'match' ? '✓' : '✗'} ${c.entry.fileName ?? describe(c.checkedNames[0])} (${labelOf(c)})`);

      let type = 'info';
      if (mismatches > 0) type = 'error';
      else if (matches > 0) type = 'success';

      return { type, title: `Checksum list: ${parts.join(', ') || 'nothing to check yet'}`, detail: '', lines };
    });

    return {
      // Constants
      HASH_ALGORITHMS,
      TEXT_RESULT_NAME,
      maxFileSize: formatFileSize(FILE_SIZE_LIMITS.MAX_SIZE, 0),

      // Snackbar
      snackbar,
      snackbarColor,
      snackbarText,
      showSnackbar,

      // State
      checksumFileInput,
      expectedInput,
      fileResults,
      isHashing,
      plainText,
      progress,
      progressPercent,
      selectedAlgorithms,
      selectedFiles,
      textHashes,
      wasCancelled,

      // Computed
      exportableAlgorithms,
      hashedFiles,
      identicalGroups,
      verificationSummary,

      // Methods
      cancelHashing,
      downloadChecksums,
      formatFileSize,
      handleClearText,
      handlePaste,
      handlePasteExpected,
      highlightsFor,
      loadChecksumFile,
      scheduleTextHash,
      startFileHashing
    };
  }
};
</script>

<style scoped>
.file-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
